// The egress firewall (PRV-05): the one module that may open network connections. Every request
// is appended to the privacy ledger before it is sent, so even one that then fails is shown. Each
// entry point takes only an `EgressPayload` (public data, ciphertext, the de-identified summary or a
// content-free counter); `Phi<T>` has no conformance, and the unavailable overloads below turn an
// attempt to pass health data into a compile error. EgressScanTests fails the build of the tests if
// a networking API appears in any other source file (the auth adapter, which owns sign-in, aside).
import FirebaseAILogic
import FirebaseCore
import FirebaseFirestore
import FirebaseFunctions
import FirebaseMessaging
import FirebaseRemoteConfig
import Foundation
import FoundationModels
import InclusionApplication
import InclusionDomain
import InclusionRecords
import UserNotifications

let firestoreHost = "firestore.googleapis.com"
let functionsHost = "us-central1-cloudfunctions.net"
private let functionsRegion = "us-central1"

/// What a request is, for the ledger.
public struct EgressEntry: Sendable {
    let host: String, purpose: LedgerPurpose, bytesOut: Int, bytesIn: Int, dataClass: DataClass, carriesPatientData: Bool
    var ledger: NewLedgerEntry {
        NewLedgerEntry(host: host, purpose: purpose, bytesOut: bytesOut, bytesIn: bytesIn, dataClass: dataClass, carriesPatientData: carriesPatientData)
    }
}

public final class Egress: @unchecked Sendable {
    let ledger: LedgerPort
    private let base: URL
    private let session: URLSession
    private let db: Firestore
    private lazy var rc: RemoteConfig = {
        let r = RemoteConfig.remoteConfig()
        let s = RemoteConfigSettings(); s.minimumFetchInterval = 3600; r.configSettings = s
        r.setDefaults(RemoteSettings.defaultValues.mapValues { v -> NSObject in
            switch v {
            case let b as Bool: NSNumber(value: b)
            case let i as Int: NSNumber(value: i)
            case let s as String: s as NSString
            default: "\(v)" as NSString
            }
        })
        return r
    }()

    init(ledger: LedgerPort, baseURL: URL, db: Firestore) {
        self.ledger = ledger
        self.base = baseURL
        self.db = db
        let config = URLSessionConfiguration.ephemeral
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpCookieStorage = nil
        session = URLSession(configuration: config)
    }

    private func record(_ e: EgressEntry) async { await ledger.append(e.ledger) }

    // MARK: Public downloads (the trial list and demo pack: identical for everyone)

    func get(_ path: String, purpose: LedgerPurpose) async throws -> (status: Int, body: Public<Data>) {
        await record(EgressEntry(host: base.host() ?? "", purpose: purpose, bytesOut: 0, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        let (data, res) = try await session.data(from: base.appending(path: path))
        return ((res as? HTTPURLResponse)?.statusCode ?? 0, Public(data))
    }

    // MARK: Firestore: the bundle cache (on the device), briefs and reports

    /// Loads verified bundle bytes into Firestore's local cache. Nothing is sent.
    func cacheBundle(_ bytes: Public<Data>) async throws { _ = try await db.loadBundle(bytes.value) }

    /// Reads the trial programs of a named query from the local cache only.
    func cachedPrograms(namedQuery: String) async -> [Any] {
        guard let q = await db.getQuery(named: namedQuery), let snap = try? await q.getDocuments(source: .cache) else { return [] }
        return snap.documents.compactMap { $0.data()["program"].map(firestorePlain) }
    }

    /// An encrypted brief (CARE-02): ciphertext and IV only; the key never leaves the link.
    func uploadBrief(id: String, _ sealed: Sealed, iv: Data, expiresAt: Date) async throws {
        await record(EgressEntry(host: firestoreHost, purpose: .BRIEF_UPLOAD, bytesOut: sealed.bytes.count + iv.count, bytesIn: 0, dataClass: .ENCRYPTED, carriesPatientData: true))
        try await db.collection("briefs").document(id).setData([
            "ct": Data(sealed.bytes), "iv": iv, "v": 1, "createdAt": FieldValue.serverTimestamp(), "expireAt": Timestamp(date: expiresAt),
        ])
    }

    /// The encrypted answers to one brief, as (ciphertext, iv) pairs.
    func briefAnswers(id: String) async throws -> [(ct: Data, iv: Data)] {
        let snap = try await db.collection("briefs").document(id).collection("answers").getDocuments()
        let out: [(ct: Data, iv: Data)] = snap.documents.compactMap { d in
            guard let ct = d.data()["ct"] as? Data, let iv = d.data()["iv"] as? Data else { return nil }
            return (ct, iv)
        }
        await record(EgressEntry(host: firestoreHost, purpose: .BRIEF_ANSWERS, bytesOut: 0, bytesIn: out.reduce(0) { $0 + $1.ct.count }, dataClass: .ENCRYPTED, carriesPatientData: false))
        return out
    }

    /// A problem report about a trial's public data (OPS-02). No patient data.
    func reportProblem(_ report: Public<[String: String]>) async throws {
        var doc: [String: Any] = report.value
        doc["createdAt"] = FieldValue.serverTimestamp()
        await record(EgressEntry(host: firestoreHost, purpose: .PROBLEM_REPORT, bytesOut: "\(report.value)".utf8.count, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        _ = try await db.collection("problemReports").addDocument(data: doc)
    }

    /// The public Criteria Pressure Map totals (ECO-02).
    func pressureTotals(method: String) async -> [String: Int]? {
        await record(EgressEntry(host: firestoreHost, purpose: .PRESSURE_MAP, bytesOut: 0, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        guard let snap = try? await db.collection("pressure").document(method).getDocument() else { return nil }
        guard let counts = snap.get("counts") as? [String: Any] else { return [:] }
        return counts.compactMapValues { ($0 as? NSNumber)?.intValue }
    }

    // MARK: Cloud Functions (content-free counters, one randomized word)

    /// Calls a callable with a single-use App Check token. The payload must be content-free.
    func call<P: EgressPayload>(_ name: String, _ payload: P, fields: [String: JSONValue], purpose: LedgerPurpose, dataClass: DataClass,
                                carriesPatientData: Bool) async throws {
        let body = fields.mapValues(plainValue)
        await record(EgressEntry(host: functionsHost, purpose: purpose, bytesOut: (try? JSONSerialization.data(withJSONObject: body).count) ?? 0,
                                 bytesIn: 0, dataClass: dataClass, carriesPatientData: carriesPatientData))
        let callable = Functions.functions(region: functionsRegion).httpsCallable(name, options: HTTPSCallableOptions(requireLimitedUseAppCheckTokens: true))
        _ = try await callable.call(body)
    }

    @available(*, unavailable, message: "Health data never leaves the device (PRV-05)")
    func call<T>(_ name: String, _ payload: Phi<T>, fields: [String: JSONValue], purpose: LedgerPurpose, dataClass: DataClass, carriesPatientData: Bool) async throws {}

    // MARK: Remote Config

    func fetchRemoteConfig() async {
        // Within the hour after a good fetch the SDK sends nothing: activate, and record nothing.
        if rc.lastFetchStatus == .success, let last = rc.lastFetchTime, Date().timeIntervalSince(last) < 3600 {
            _ = try? await rc.activate()
            return
        }
        await record(EgressEntry(host: "firebaseremoteconfig.googleapis.com", purpose: .REMOTE_CONFIG, bytesOut: 0, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        _ = try? await rc.fetchAndActivate()
    }

    func remoteSettings() -> RemoteSettings {
        let rc = self.rc
        return RemoteSettings.read(
            bool: { k in rc.configValue(forKey: k).source == .static ? nil : rc.configValue(forKey: k).boolValue },
            number: { k in rc.configValue(forKey: k).source == .static ? nil : rc.configValue(forKey: k).numberValue.doubleValue },
            string: { k in rc.configValue(forKey: k).source == .static ? nil : rc.configValue(forKey: k).stringValue })
    }

    // MARK: Cloud Messaging: the shared, content-free trial-list topic (TRI-06)

    func setTopic(_ topic: String, subscribed: Bool) async throws {
        await record(EgressEntry(host: "fcm.googleapis.com", purpose: .PUSH_REGISTRATION, bytesOut: topic.utf8.count, bytesIn: 0, dataClass: .PUBLIC, carriesPatientData: false))
        let m = Messaging.messaging()
        if subscribed {
            m.isAutoInitEnabled = true
            try await m.subscribe(toTopic: topic)
        } else {
            try await m.unsubscribe(fromTopic: topic)
        }
    }

    func setAPNsToken(_ token: Data) { Messaging.messaging().apnsToken = token }

    // MARK: The private cloud backup (consented, de-identified summary only)

    /// One judge batch through Gemini in Firebase AI Logic, with the same tools and output channel as
    /// on the device. Only the de-identified summary and public questions are in the prompt.
    /// Below iOS 27 there is no GeminiLanguageModel: nothing is sent, so nothing is recorded.
    func cloudJudge(_ summary: DeidentifiedSummary, prompt: String, model: String, tools: [any FoundationModels.Tool]) async throws {
        #if compiler(>=6.4) && canImport(GeminiLanguageModel)
        if #available(iOS 27.0, macOS 27.0, *) {
            // On the ledger before it is sent, so even a request that then fails is shown.
            await record(EgressEntry(host: "firebasevertexai.googleapis.com", purpose: .MODEL_CLOUD_BACKUP, bytesOut: prompt.utf8.count, bytesIn: 0, dataClass: .DEIDENTIFIED, carriesPatientData: true))
            let gemini = FirebaseAI.firebaseAI(backend: .googleAI()).geminiLanguageModel(name: model)
            _ = try await LanguageModelSession(model: gemini, tools: tools).respond(to: prompt)
            return
        }
        #endif
        throw CloudUnavailable()
    }

    @available(*, unavailable, message: "Health data never leaves the device (PRV-05)")
    func cloudJudge<T>(_ phi: Phi<T>, prompt: String, model: String, tools: [any FoundationModels.Tool]) async throws {}
}

// MARK: The public test explainer (public text only: PublicTestPrompt)

extension Egress {
    /// One public explanation through Gemini in Firebase AI Logic (ExplainerRouter records it first).
    func cloudExplain(_ prompt: PublicTestPrompt, model: String) async throws -> String {
        try await cloudExplainPublic(prompt.text, model: model)
    }

    /// Visit Loop's public drug explainer (a PublicDrugPrompt only: a drug's public name).
    func cloudExplain(_ prompt: PublicDrugPrompt, model: String) async throws -> String {
        try await cloudExplainPublic(prompt.text, model: model)
    }

    /// Only ever called with the text of a PublicTestPrompt or a PublicDrugPrompt (above).
    private func cloudExplainPublic(_ publicText: String, model: String) async throws -> String {
        #if compiler(>=6.4) && canImport(GeminiLanguageModel)
        if #available(iOS 27.0, macOS 27.0, *) {
            let gemini = FirebaseAI.firebaseAI(backend: .googleAI()).geminiLanguageModel(name: model)
            return try await LanguageModelSession(model: gemini).respond(to: publicText).content
        }
        #endif
        throw CloudUnavailable()
    }

    @available(*, unavailable, message: "Health data never leaves the device (PRV-05)")
    func cloudExplain<T>(_ phi: Phi<T>, model: String) async throws -> String { "" }
}

struct CloudUnavailable: Error {}

/// Firestore values as plain JSON objects (timestamps as ISO strings).
func firestorePlain(_ v: Any) -> Any {
    switch v {
    case let d as [String: Any]: return d.mapValues(firestorePlain)
    case let a as [Any]: return a.map(firestorePlain)
    case let t as Timestamp: return ISO8601DateFormatter().string(from: t.dateValue())
    default: return v
    }
}

/// JSON values as Firebase's callable encoder expects them.
func plainValue(_ v: JSONValue) -> Any {
    switch v {
    case .null: NSNull()
    case .bool(let b): b
    case .number(let n): n.rounded() == n && abs(n) < 1e15 ? Int(n) as Any : n as Any
    case .string(let s): s
    case .array(let a): a.map(plainValue)
    case .object(let o): o.mapValues(plainValue)
    }
}

// MARK: - Hearth capability mailboxes (PRV-14)

/// circles/{128-bit id}/{box}/{doc} = { ct, iv, v, updatedAt, expireAt, rk? }: ciphertext only, on the
/// privacy ledger before it leaves.
public final class FirestoreMailbox: CircleMailboxPort, @unchecked Sendable {
    private let db: Firestore
    private let ledger: any LedgerPort
    public init(db: Firestore, ledger: any LedgerPort) { self.db = db; self.ledger = ledger }

    private func col(_ c: String, _ b: String) -> CollectionReference { db.collection("circles").document(c).collection(b) }

    public func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) async throws {
        // Inbox messages are judge batches (requests) or verdicts (answers); both derive from a patient.
        let purpose: LedgerPurpose = purpose ?? (box == "hearthPair" ? .HEARTH_PAIRING : box == "hearthInbox" ? .HEARTH_RELAY_REQUEST : .HEARTH_SYNC)
        await ledger.append(NewLedgerEntry(host: "firestore.googleapis.com", purpose: purpose, bytesOut: sealed.ct.count + sealed.iv.count,
                                           bytesIn: 0, dataClass: .ENCRYPTED, carriesPatientData: box != "hearthPair"))
        let ttl = Double(HearthEnvelope.boxTtlHours[box] ?? 1) * 3600 - 60
        var doc: [String: Any] = ["ct": sealed.ct, "iv": sealed.iv, "v": v, "updatedAt": FieldValue.serverTimestamp(),
                                  "expireAt": Timestamp(date: Date().addingTimeInterval(ttl))]
        if let rk { doc["rk"] = rk }
        try await col(circle, box).document(id).setData(doc)
    }

    private func item(_ id: String, _ d: [String: Any]?) -> MailItem? {
        guard let ct = d?["ct"] as? Data, let iv = d?["iv"] as? Data, let v = d?["v"] as? Int else { return nil }
        return MailItem(id: id, box: SealedBox(ct: ct, iv: iv), v: v, rk: d?["rk"] as? String)
    }

    public func get(circle: String, box: String, id: String) async -> MailItem? {
        guard let s = try? await col(circle, box).document(id).getDocument() else { return nil }
        return item(s.documentID, s.data())
    }

    public func list(circle: String, box: String, rk: String?) async -> [MailItem] {
        let q: Query = rk.map { col(circle, box).whereField("rk", isEqualTo: $0) } ?? col(circle, box)
        guard let s = try? await q.getDocuments() else { return [] }
        return s.documents.compactMap { item($0.documentID, $0.data()) }
    }

    public func remove(circle: String, box: String, id: String) async {
        try? await col(circle, box).document(id).delete()
    }

    /// A live listener: each server change wakes the circle; ciphertext that arrives is on the ledger.
    public func watch(circle: String, box: String, rk: String?, onChange: @escaping @Sendable () -> Void) -> HearthWatch {
        let q: Query = rk.map { col(circle, box).whereField("rk", isEqualTo: $0) } ?? col(circle, box)
        let ledger = self.ledger
        let reg = q.addSnapshotListener { snap, _ in
            guard let snap else { return }
            var bytes = 0
            for c in snap.documentChanges where c.type != .removed && !c.document.metadata.hasPendingWrites {
                bytes += (c.document.data()["ct"] as? Data)?.count ?? 0
            }
            if bytes > 0 && !snap.metadata.isFromCache {
                let purpose: LedgerPurpose = box == "hearthInbox" ? .HEARTH_RELAY_VERDICTS : box == "hearthPair" ? .HEARTH_PAIRING : .HEARTH_SYNC
                Task { await ledger.append(NewLedgerEntry(host: "firestore.googleapis.com", purpose: purpose, bytesOut: 0, bytesIn: bytes,
                                                          dataClass: .ENCRYPTED, carriesPatientData: false)) }
            }
            onChange()
        }
        let handle = ListenerHandle(reg)
        return HearthWatch { handle.reg.remove() }
    }
}

/// A Firestore listener registration (thread-safe to remove; the SDK type isn't marked Sendable).
private final class ListenerHandle: @unchecked Sendable {
    let reg: any ListenerRegistration
    init(_ reg: any ListenerRegistration) { self.reg = reg }
}

// MARK: - Patient portal (REC-03, RBC-02): SMART on FHIR requests

/// The portal's HTTP exchange. SmartPortal writes each request to the ledger before handing it
/// here. Ephemeral session (no cookies, no cache), redirects never followed (a redirect could carry
/// the token elsewhere), and bodies streamed and capped at PORTAL_MAX_RESPONSE_BYTES.
final class PortalHTTP: NSObject, SmartTransport, URLSessionTaskDelegate, @unchecked Sendable {
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 60
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    func send(_ r: SmartRequest) async throws -> SmartResponse {
        guard let url = URL(string: r.url) else { throw PortalError.FAILED }
        var req = URLRequest(url: url)
        for (k, v) in r.headers { req.setValue(v, forHTTPHeaderField: k) }
        if let form = r.form {
            req.httpMethod = "POST"
            req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            req.httpBody = Data(form.utf8)
        }
        do {
            let (bytes, res) = try await session.bytes(for: req)
            let status = (res as? HTTPURLResponse)?.statusCode ?? 0
            // A body that says it is too large is refused before it is read.
            guard res.expectedContentLength <= Int64(PORTAL_MAX_RESPONSE_BYTES) else { bytes.task.cancel(); throw PortalError.FAILED }
            guard (200..<300).contains(status) else { bytes.task.cancel(); return SmartResponse(status: status, body: Data()) }
            do { return SmartResponse(status: status, body: try await readCapped(bytes, cap: PORTAL_MAX_RESPONSE_BYTES)) } catch {
                bytes.task.cancel()
                throw error
            }
        } catch let e as URLError where [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost, .dataNotAllowed].contains(e.code) {
            throw PortalOffline()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest) async -> URLRequest? { nil }

}

/// Reads a streamed body, counting as it goes: one byte past `cap` stops the read with FAILED, with
/// or without a Content-Length (a chunked response is never buffered whole first).
func readCapped<S: AsyncSequence>(_ bytes: S, cap: Int) async throws -> Data where S.Element == UInt8 {
    var out = Data()
    for try await b in bytes {
        guard out.count < cap else { throw PortalError.FAILED }
        out.append(b)
    }
    return out
}

// MARK: - Hearth content-free push

/// circles/{id}/hearthPushAuth/key, circles/{id}/hearthPush/{slot} and circles/{id}/hearthPing/{id}:
/// the same documents and rules as web and Android (HearthPushCrypto signs them). No uid, no name,
/// no content; every write is on the privacy ledger before it leaves.
public final class FirestorePushStore: HearthPushStorePort, @unchecked Sendable {
    private let db: Firestore
    private let ledger: any LedgerPort
    private let now: @Sendable () -> Date
    private let lock = NSLock()
    private var authed = Set<String>()
    /// Matches the rules' caps (30 days, one hour), less a minute of clock skew.
    private static let pushTtl: TimeInterval = 720 * 3600 - 60
    private static let pingTtl: TimeInterval = 3600 - 60

    public init(db: Firestore, ledger: any LedgerPort, now: @escaping @Sendable () -> Date = { Date() }) {
        self.db = db; self.ledger = ledger; self.now = now
    }

    private func col(_ c: String, _ b: String) -> CollectionReference { db.collection("circles").document(c).collection(b) }
    private func record(_ purpose: LedgerPurpose, _ bytes: Int) async {
        await ledger.append(NewLedgerEntry(host: firestoreHost, purpose: purpose, bytesOut: bytes, bytesIn: 0, dataClass: .NONE, carriesPatientData: false))
    }
    private func millis() -> Int64 { Int64((now().timeIntervalSince1970 * 1000).rounded()) }

    public func ensureAuth(_ c: PushCircle) async {
        if lock.withLock({ authed.contains(c.circle) }) { return }
        let key = HearthPushCrypto.pushAuthKey(alertKey: c.alertKey)
        await record(.HEARTH_PUSH_REGISTRATION, key.utf8.count)
        // Create-only: when another member registered it first, the write is refused, which is fine.
        try? await col(c.circle, "hearthPushAuth").document("key").setData(["key": key, "at": FieldValue.serverTimestamp()])
        _ = lock.withLock { authed.insert(c.circle) }
    }

    public func register(_ c: PushCircle, token: String) async throws {
        let key = HearthPushCrypto.pushAuthKey(alertKey: c.alertKey)
        let ts = millis()
        let mac = HearthPushCrypto.registrationMac(key: key, slot: c.slot, token: token, ts: ts)
        await record(.HEARTH_PUSH_REGISTRATION, token.utf8.count + mac.utf8.count + 8)
        try await col(c.circle, "hearthPush").document(c.slot).setData([
            "token": token, "ts": ts, "mac": mac, "updatedAt": FieldValue.serverTimestamp(),
            "expireAt": Timestamp(date: Date(timeIntervalSince1970: Double(ts) / 1000 + Self.pushTtl)),
        ])
    }

    public func unregister(_ c: PushCircle) async {
        await record(.HEARTH_PUSH_REGISTRATION, 0)
        try? await col(c.circle, "hearthPush").document(c.slot).delete()
    }

    public func ping(_ c: PushCircle, id: String) async throws {
        let key = HearthPushCrypto.pushAuthKey(alertKey: c.alertKey)
        let ts = millis()
        let mac = HearthPushCrypto.pingMac(key: key, pingId: id, slot: c.slot, ts: ts)
        await record(.HEARTH_PUSH_PING, c.slot.utf8.count + mac.utf8.count + 8)
        try await col(c.circle, "hearthPing").document(id).setData([
            "slot": c.slot, "ts": ts, "mac": mac, "at": FieldValue.serverTimestamp(),
            "expireAt": Timestamp(date: Date(timeIntervalSince1970: Double(ts) / 1000 + Self.pingTtl)),
        ])
    }
}

/// The Cloud Messaging token for Hearth push. APNs registration happens at launch (AppDelegate);
/// the token exists only once the person turns Hearth push (or Amendment Watch) on.
public struct FCMPushMessaging: PushMessagingPort {
    private let ledger: any LedgerPort
    public init(ledger: any LedgerPort) { self.ledger = ledger }

    public func permission() async -> PushPermission {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: .granted
        case .denied: .denied
        case .notDetermined: .notDetermined
        @unknown default: .unsupported
        }
    }

    public func requestPermission() async -> PushPermission {
        // Never asked, or only quiet (provisional) delivery from Amendment Watch: ask for alerts.
        let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        if status == .notDetermined || status == .provisional {
            _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        }
        return await permission()
    }

    public func token() async -> String? {
        await ledger.append(NewLedgerEntry(host: "fcmregistrations.googleapis.com", purpose: .HEARTH_PUSH_REGISTRATION, bytesOut: 0, bytesIn: 0,
                                           dataClass: .NONE, carriesPatientData: false))
        let m = Messaging.messaging()
        m.isAutoInitEnabled = true
        return try? await m.token()
    }
}
