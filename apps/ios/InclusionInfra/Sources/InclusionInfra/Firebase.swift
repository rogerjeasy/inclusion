// Firebase adapters (mirror the web's infra and the Android :infra module): trial bundle, models,
// brief relay, reports, Remote Config and auth. Every network call is recorded in the privacy ledger.
import CryptoKit
import FirebaseAILogic
import FirebaseAppCheck
import FirebaseAuth
import FirebaseCore
import FirebaseFirestore
import FirebaseRemoteConfig
import Foundation
import FoundationModels
import InclusionApplication
import InclusionDomain

private let firestoreHost = "firestore.googleapis.com"

// MARK: - Trial bundle

public final class BundleTrials: TrialsPort, @unchecked Sendable {
    private let db: Firestore, ledger: LedgerPort, base: URL
    private let defaults = UserDefaults.standard
    private let key = "inclusion.trialBundle"

    public init(db: Firestore, ledger: LedgerPort, baseURL: URL) { self.db = db; self.ledger = ledger; self.base = baseURL }

    private func installed() -> InstalledBundle? {
        guard let s = defaults.string(forKey: key), let j = try? InclusionDomain.JSONValue.parse(s), let v = j["version"]?.finiteNumber,
              let sha = j["sha256"]?.stringValue, let q = j["namedQuery"]?.stringValue, let b = j["builtAt"]?.stringValue else { return nil }
        return InstalledBundle(version: Int(v), sha256: sha, trials: Int(j["trials"]?.finiteNumber ?? 0), namedQuery: q, builtAt: b)
    }

    private func get(_ path: String, _ purpose: LedgerPurpose) async throws -> (Int, Data) {
        // Egress call site: both downloads are Public and identical for everyone.
        await ledger.append(NewLedgerEntry(host: base.host() ?? "", purpose: purpose, bytesOut: 0, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        var req = URLRequest(url: base.appending(path: path))
        req.cachePolicy = .reloadIgnoringLocalCacheData
        let (data, res) = try await URLSession.shared.data(for: req)
        return ((res as? HTTPURLResponse)?.statusCode ?? 0, data)
    }

    public func sync() async -> TrialsSync {
        let current = installed()
        let now = ISO8601DateFormatter().string(from: Date())
        func ready(_ b: InstalledBundle, _ updated: Bool) -> TrialsSync { .ready(b, updated: updated, stale: isStale(b.builtAt, nowIso: now)) }
        func fallback(_ r: TrialsUnavailable) -> TrialsSync { current.map { ready($0, false) } ?? .unavailable(r) }
        let manifest: BundleManifest
        do {
            let (code, body) = try await get(MANIFEST_PATH, .TRIAL_LIST_CHECK)
            if code == 404 { return fallback(.NOT_PUBLISHED) }
            guard (200..<300).contains(code) else { return fallback(.OFFLINE) }
            guard let j = JSONText.read(body), let m = parseManifest(j) else { return fallback(.INVALID) }
            manifest = m
        } catch { return fallback(.OFFLINE) }
        switch planSync(current, manifest) {
        case .rejectSchema: return fallback(.SCHEMA)
        case .keep: if let c = current { return ready(c, false) }
        case .download: break
        }
        guard let (code, bytes) = try? await get(manifest.path, .TRIAL_LIST_DOWNLOAD), (200..<300).contains(code) else { return fallback(.OFFLINE) }
        // Integrity: only the exact bytes buildBundle published are ever loaded.
        let sha = SHA256Hex.of(bytes)
        guard bytes.count == manifest.bytes, sha == manifest.sha256 else { return fallback(.INVALID) }
        do { _ = try await db.loadBundle(bytes) } catch { return fallback(.INVALID) }
        let next = installedFrom(manifest)
        defaults.set(JSONText.write(.object(["version": .number(Double(next.version)), "sha256": .string(next.sha256), "trials": .number(Double(next.trials)),
                                             "namedQuery": .string(next.namedQuery), "builtAt": .string(next.builtAt)])), forKey: key)
        return ready(next, true)
    }

    private let packCache = NSCache<NSNumber, NSString>()

    /// The public demo pack for a bundle version, cached in memory; nil when not published.
    public func demoPack(_ bundleVersion: Int) async -> InclusionDomain.JSONValue? {
        if let s = packCache.object(forKey: NSNumber(value: bundleVersion)) { return try? InclusionDomain.JSONValue.parse(s as String) }
        guard let (code, body) = try? await get(demoPackPath(bundleVersion), .TRIAL_LIST_DOWNLOAD), (200..<300).contains(code),
              let text = String(data: body, encoding: .utf8) else { return nil }
        packCache.setObject(text as NSString, forKey: NSNumber(value: bundleVersion))
        return try? InclusionDomain.JSONValue.parse(text)
    }

    public func programs() async -> [CriteriaProgram] {
        guard let current = installed(), let q = await db.getQuery(named: current.namedQuery),
              let snap = try? await q.getDocuments(source: .cache) else { return [] }
        return snap.documents.compactMap { d in
            guard let program = d.data()["program"], let data = try? JSONSerialization.data(withJSONObject: firestorePlain(program)) else { return nil }
            return try? JSONDecoder().decode(CriteriaProgram.self, from: data)
        }
    }
}

/// Firestore values → plain JSON objects (timestamps as ISO strings).
func firestorePlain(_ v: Any) -> Any {
    switch v {
    case let d as [String: Any]: return d.mapValues(firestorePlain)
    case let a as [Any]: return a.map(firestorePlain)
    case let t as Timestamp: return ISO8601DateFormatter().string(from: t.dateValue())
    default: return v
    }
}

enum SHA256Hex {
    static func of(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }
}

// MARK: - Models (Apple's on-device model; Gemini through Firebase only with consent)

public final class Models: @unchecked Sendable {
    private let ledger: LedgerPort, config: ConfigPort
    private let cloudModel = "gemini-3.5-flash-lite"

    public init(ledger: LedgerPort, config: ConfigPort) { self.ledger = ledger; self.config = config }

    static func availability() -> ModelAvailability {
        switch SystemLanguageModel.default.availability {
        case .available: return .available
        case .unavailable(.modelNotReady): return .downloading
        case .unavailable(.appleIntelligenceNotEnabled): return .downloadable
        default: return .unavailable
        }
    }

    private func onDevice(_ prompt: String) async throws -> String {
        let session = LanguageModelSession(model: SystemLanguageModel.default)
        let text = try await session.respond(to: prompt).content
        await ledger.append(NewLedgerEntry(host: "this device", purpose: .MODEL_ON_DEVICE, bytesOut: 0, bytesIn: 0, dataClass: .NONE, carriesPatientData: false))
        return text
    }

    private func inCloud(_ prompt: String) async throws -> String {
        // The request may leave even if it then fails: record it first, honestly, as de-identified.
        await ledger.append(NewLedgerEntry(host: "firebasevertexai.googleapis.com", purpose: .MODEL_CLOUD_BACKUP, bytesOut: prompt.utf8.count, bytesIn: 0, dataClass: .DEIDENTIFIED, carriesPatientData: true))
        if #available(iOS 27.0, macOS 27.0, *) {
            let model = FirebaseAI.firebaseAI(backend: .googleAI()).geminiLanguageModel(name: cloudModel)
            return try await LanguageModelSession(model: model).respond(to: prompt).content
        }
        throw CancellationError()
    }

    public var judge: JudgePort { Judge(models: self) }
    public var device: DeviceModelPort { Device(models: self) }

    struct Judge: JudgePort {
        let models: Models
        func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode) async -> JudgeResult {
            // Turning the backup off takes effect at once, and the Remote Config kill switch wins.
            let cloud = mode == .CLOUD_BACKUP && models.config.cloudBackupEnabled()
            let device = Models.availability() == .available
            if !device && !cloud { return JudgeResult(reply: .error(.sdk), source: nil) }
            let prompt = buildJudgePrompt(summary, batch)
            do {
                if device { return JudgeResult(reply: .text(try await models.onDevice(prompt)), source: .ON_DEVICE) }
                return JudgeResult(reply: .text(try await models.inCloud(prompt)), source: .IN_CLOUD)
            } catch {
                let text = "\(error)"
                let code: JudgeError = text.localizedCaseInsensitiveContains("quota") || text.contains("429") ? .quota
                    : text.localizedCaseInsensitiveContains("timeout") ? .timeout : text.localizedCaseInsensitiveContains("busy") ? .busy : .sdk
                return JudgeResult(reply: .error(code), source: nil)
            }
        }
    }

    /// Always on the device (Pathology Lens): never falls back to the cloud.
    struct Device: DeviceModelPort {
        let models: Models
        func availability() async -> ModelAvailability { Models.availability() }
        func readText(_ prompt: String) async throws -> String {
            guard Models.availability() == .available else { throw CancellationError() }
            return try await models.onDevice(prompt)
        }
    }
}

// MARK: - Brief relay and reports

public final class FirestoreRelay: BriefRelayPort, @unchecked Sendable {
    private let db: Firestore, ledger: LedgerPort
    public init(db: Firestore, ledger: LedgerPort) { self.db = db; self.ledger = ledger }

    public func share(_ brief: InclusionDomain.JSONValue, ttlDays: Int) async throws -> SealedBriefRef {
        let id = Sealing.b64url(Sealing.random(16))
        let key = Sealing.random(32)
        let (ct, iv) = try Sealing.seal(key: key, Data(JSONText.write(brief).utf8), aad: "brief:\(id)")
        let expires = Date().addingTimeInterval(Double(ttlDays) * 86_400 - 60)
        await ledger.append(NewLedgerEntry(host: firestoreHost, purpose: .BRIEF_UPLOAD, bytesOut: ct.count + 12, bytesIn: 0, dataClass: .ENCRYPTED, carriesPatientData: true))
        try await db.collection("briefs").document(id).setData([
            "ct": ct, "iv": iv, "v": 1, "createdAt": FieldValue.serverTimestamp(), "expireAt": Timestamp(date: expires),
        ])
        return SealedBriefRef(id: id, key: Sealing.b64url(key), expiresAt: ISO8601DateFormatter().string(from: expires))
    }

    public func answers(id: String, key: String) async throws -> [InclusionDomain.JSONValue] {
        guard let k = Sealing.fromB64url(key) else { return [] }
        let snap = try await db.collection("briefs").document(id).collection("answers").getDocuments()
        var bytes = 0
        let out: [InclusionDomain.JSONValue] = snap.documents.compactMap { d in
            guard let ct = d.data()["ct"] as? Data, let iv = d.data()["iv"] as? Data else { return nil }
            bytes += ct.count
            // Not encrypted with this brief's key: ignore.
            return (try? Sealing.unseal(key: k, ct: ct, iv: iv, aad: "answer:\(id)")).flatMap(JSONText.read)
        }
        await ledger.append(NewLedgerEntry(host: firestoreHost, purpose: .BRIEF_ANSWERS, bytesOut: 0, bytesIn: bytes, dataClass: .ENCRYPTED, carriesPatientData: false))
        return out
    }
}

public final class FirestoreReports: ReportsPort, @unchecked Sendable {
    private let db: Firestore, ledger: LedgerPort
    public init(db: Firestore, ledger: LedgerPort) { self.db = db; self.ledger = ledger }
    public func send(nctId: String, category: ReportCategory, comment: String?) async throws {
        var doc: [String: Any] = ["nctId": nctId, "category": category.rawValue, "createdAt": FieldValue.serverTimestamp()]
        if let c = comment?.trimmingCharacters(in: .whitespacesAndNewlines), !c.isEmpty { doc["comment"] = String(c.prefix(500)) }
        await ledger.append(NewLedgerEntry(host: firestoreHost, purpose: .PROBLEM_REPORT, bytesOut: "\(doc)".utf8.count, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        _ = try await db.collection("problemReports").addDocument(data: doc)
    }
}

public final class RemoteConfigAdapter: ConfigPort, @unchecked Sendable {
    private let ledger: LedgerPort
    private lazy var rc: RemoteConfig = {
        let r = RemoteConfig.remoteConfig()
        let s = RemoteConfigSettings(); s.minimumFetchInterval = 3600; r.configSettings = s
        r.setDefaults(["cloud_backup_enabled": NSNumber(value: true), "shortlist_size": NSNumber(value: 30)])
        return r
    }()
    public init(ledger: LedgerPort) { self.ledger = ledger }
    public func cloudBackupEnabled() -> Bool { rc.configValue(forKey: "cloud_backup_enabled").boolValue }
    public func shortlistSize() -> Int { let n = rc.configValue(forKey: "shortlist_size").numberValue.intValue; return (1...200).contains(n) ? n : 30 }
    public func refresh() async {
        await ledger.append(NewLedgerEntry(host: "firebaseremoteconfig.googleapis.com", purpose: .REMOTE_CONFIG, bytesOut: 0, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        _ = try? await rc.fetchAndActivate()
    }
}

// MARK: - Auth

func authError(_ e: Error) -> AuthError {
    let ns = e as NSError
    switch AuthErrorCode(rawValue: ns.code) {
    case .wrongPassword, .userNotFound, .invalidCredential: return .invalid_credentials
    case .invalidEmail: return .invalid_email
    case .weakPassword: return .weak_password
    case .emailAlreadyInUse: return .email_in_use
    case .accountExistsWithDifferentCredential: return .account_exists_with_other_provider
    case .invalidPhoneNumber: return .invalid_phone
    case .invalidVerificationCode: return .invalid_code
    case .sessionExpired: return .code_expired
    case .tooManyRequests: return .too_many_requests
    case .networkError: return .network
    case .operationNotAllowed: return .provider_unavailable
    default: return .unknown
    }
}

public final class FirebaseAuthAdapter: AuthPort, @unchecked Sendable {
    public init() {}
    private var auth: Auth { Auth.auth() }
    private func user(_ u: User) -> SessionUser { SessionUser(uid: u.uid, anonymous: u.isAnonymous, email: u.email) }

    public func current() -> SessionUser? { auth.currentUser.map(user) }

    public func observe(_ listener: @escaping @Sendable (SessionUser?) -> Void) -> AnyObject {
        auth.addStateDidChangeListener { [weak self] _, u in listener(u.flatMap { self?.user($0) }) } as AnyObject
    }

    /// Ends any session first: a demo's anonymous user is deleted, never linked into an account.
    private func clean() async {
        if let u = auth.currentUser, u.isAnonymous { try? await u.delete() }
        try? auth.signOut()
    }

    private func run(_ f: () async throws -> AuthDataResult) async throws(AuthError) -> SessionUser {
        do { return user(try await f().user) } catch { throw authError(error) }
    }

    public func startDemo() async throws(AuthError) -> SessionUser { await clean(); return try await run { try await auth.signInAnonymously() } }
    public func endDemo() async { await clean() }
    public func signInEmail(_ email: String, _ password: String) async throws(AuthError) -> SessionUser {
        await clean(); return try await run { try await auth.signIn(withEmail: email.trimmingCharacters(in: .whitespaces), password: password) }
    }
    public func createAccount(_ email: String, _ password: String) async throws(AuthError) -> SessionUser {
        await clean(); return try await run { try await auth.createUser(withEmail: email.trimmingCharacters(in: .whitespaces), password: password) }
    }
    /// The same message whether or not an account exists.
    public func sendPasswordReset(_ email: String) async { try? await auth.sendPasswordReset(withEmail: email.trimmingCharacters(in: .whitespaces)) }
    public func sendPhoneCode(_ e164: String) async throws(AuthError) -> String {
        #if os(iOS)
        do { return try await PhoneAuthProvider.provider().verifyPhoneNumber(e164, uiDelegate: nil) } catch { throw authError(error) }
        #else
        throw .provider_unavailable
        #endif
    }
    public func confirmPhoneCode(_ id: String, _ code: String) async throws(AuthError) -> SessionUser {
        #if os(iOS)
        await clean()
        let credential = PhoneAuthProvider.provider().credential(withVerificationID: id, verificationCode: code)
        return try await run { try await auth.signIn(with: credential) }
        #else
        throw .provider_unavailable
        #endif
    }
    public func signOut() async { await clean() }
    public func setLanguage(_ code: String) { auth.languageCode = code }
}

// MARK: - Factory

public struct Infra: Sendable {
    public let auth: AuthPort
    public let services: @Sendable (RecordsData) -> PatientServices
}

/// Configures Firebase (App Check before anything else) and builds every adapter.
@MainActor
public func createInfra(publicAppURL: URL, appCheckDebugToken: String?) -> Infra {
    #if DEBUG
    if let t = appCheckDebugToken, !t.isEmpty { UserDefaults.standard.set(t, forKey: "FIRAAppCheckDebugToken") }
    AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
    #else
    AppCheck.setAppCheckProviderFactory(AppAttestProviderFactoryWrapper())
    #endif
    FirebaseApp.configure()
    let db = Firestore.firestore()
    let settings = db.settings
    settings.cacheSettings = PersistentCacheSettings()
    db.settings = settings
    let ledger = VaultLedger()
    let config = RemoteConfigAdapter(ledger: ledger)
    let models = Models(ledger: ledger, config: config)
    let trials = BundleTrials(db: db, ledger: ledger, baseURL: publicAppURL)
    let relay = FirestoreRelay(db: db, ledger: ledger)
    let reports = FirestoreReports(db: db, ledger: ledger)
    return Infra(auth: FirebaseAuthAdapter()) { data in
        PatientServices(openVault: { KeychainVault(owner: $0) }, ledger: ledger, trials: trials, judge: models.judge, device: models.device,
                        relay: relay, reports: reports, config: config, data: data, clock: SystemClock(),
                        medical: makeMedicalRecords())
    }
}

/// Release builds attest with App Attest (AGENTS.md §1.7: App Check stays on).
final class AppAttestProviderFactoryWrapper: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? { AppAttestProvider(app: app) }
}
