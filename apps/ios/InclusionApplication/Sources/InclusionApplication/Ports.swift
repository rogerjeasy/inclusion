// Ports the patient side needs from infrastructure (mirror apps/web/src/application/patient/ports.ts).
import Foundation
import InclusionDomain

// MARK: Session

public struct SessionUser: Sendable, Equatable {
    public let uid: String
    /// The demo: an anonymous user with a synthetic patient only.
    public let anonymous: Bool
    public var email: String?
    public init(uid: String, anonymous: Bool, email: String? = nil) { self.uid = uid; self.anonymous = anonymous; self.email = email }
}

/// Auth error codes; the UI shows `errors_<key>` and never reveals whether an email has an account.
public enum AuthError: String, Error, Sendable {
    case invalid_credentials, invalid_email, weak_password, email_in_use, account_exists_with_other_provider, popup_closed
    case provider_unavailable, invalid_phone, invalid_code, code_expired, invalid_link, captcha_failed, too_many_requests, network, unknown
    /// The person closed the Google or Apple sheet. Not a failure: the screen shows nothing.
    case cancelled
}

/// Google and Apple sign-in, in the order the buttons appear: Apple always sits next to Google
/// (App Store guideline 4.8, AGENTS.md §2.1).
public enum SignInProvider: String, Sendable, CaseIterable { case google, apple }

/// Only the auth adapter talks to Firebase Auth (AGENTS.md §2.8).
public protocol AuthPort: Sendable {
    func current() -> SessionUser?
    func observe(_ listener: @escaping @Sendable (SessionUser?) -> Void) -> AnyObject
    func startDemo() async throws(AuthError) -> SessionUser
    func endDemo() async
    func signInEmail(_ email: String, _ password: String) async throws(AuthError) -> SessionUser
    func createAccount(_ email: String, _ password: String) async throws(AuthError) -> SessionUser
    func sendPasswordReset(_ email: String) async
    func sendPhoneCode(_ e164: String) async throws(AuthError) -> String
    func confirmPhoneCode(_ verificationId: String, _ code: String) async throws(AuthError) -> SessionUser
    /// Shows the provider's own sheet, then ends the current session (a demo is deleted, never
    /// linked) and signs in with the provider's credential. Throws `.cancelled` if the sheet is closed.
    func signIn(with provider: SignInProvider) async throws(AuthError) -> SessionUser
    func signOut() async
    func setLanguage(_ code: String)
}

// MARK: Vault and ledger

public protocol VaultPort: Sendable {
    func get(_ key: String) async -> JSONValue?
    func set(_ key: String, _ value: JSONValue) async
    func delete(_ key: String) async
    /// Panic Wipe: the key first, then the store.
    func wipe() async
    /// False while the device is locked and the vault's key can't be read (a background launch):
    /// nothing may be loaded or saved then, or an empty state could replace the real one.
    func isReadable() async -> Bool
}

public extension VaultPort {
    func isReadable() async -> Bool { true }
}

public enum DataClass: String, Sendable { case PUBLIC, DEIDENTIFIED, ENCRYPTED, NONE }

public enum LedgerPurpose: String, Sendable, CaseIterable {
    case TRIAL_LIST_CHECK, TRIAL_LIST_DOWNLOAD, MODEL_ON_DEVICE, MODEL_CLOUD_BACKUP, MODEL_DOWNLOAD
    case BRIEF_UPLOAD, BRIEF_ANSWERS, BRIEF_DELETE, RECORDS_PORTAL, PROBLEM_REPORT, REMOTE_CONFIG, SIGN_IN, APP_CHECK
    case PRESSURE_REPORT, PRESSURE_MAP
    /// Content-free counters (PRV-13, ECO-04) and the trial-list alert topic (TRI-06).
    case ROUTING_TELEMETRY, IMPACT_COUNT, PUSH_REGISTRATION
    /// RBC-06: the public test explainer (a test's public name only; prefers the cloud).
    case MODEL_PUBLIC_EXPLAINER
    /// Visit Loop: the public drug explainer (a medicine's public name only; prefers the cloud).
    case MODEL_PUBLIC_DRUG_EXPLAINER
    /// Hearth (PRV-14): pairing, encrypted shared updates, the relay to and from a family device.
    case HEARTH_PAIRING, HEARTH_SYNC, HEARTH_RELAY_REQUEST, HEARTH_RELAY_VERDICTS, HEARTH_RELAY_SERVE
    /// Hearth push: this device's Cloud Messaging token under a random slot, and a content-free ping.
    case HEARTH_PUSH_REGISTRATION, HEARTH_PUSH_PING
}

public struct NewLedgerEntry: Sendable {
    public let host: String, purpose: LedgerPurpose, bytesOut: Int, bytesIn: Int, dataClass: DataClass, carriesPatientData: Bool
    public init(host: String, purpose: LedgerPurpose, bytesOut: Int, bytesIn: Int, dataClass: DataClass, carriesPatientData: Bool) {
        self.host = host; self.purpose = purpose; self.bytesOut = bytesOut; self.bytesIn = bytesIn; self.dataClass = dataClass; self.carriesPatientData = carriesPatientData
    }
}

public struct LedgerEntry: Sendable, Equatable {
    public let id: String, at: String, host: String, purpose: LedgerPurpose, bytesOut: Int, bytesIn: Int, dataClass: DataClass, carriesPatientData: Bool
    public init(id: String, at: String, _ e: NewLedgerEntry) {
        self.id = id; self.at = at; host = e.host; purpose = e.purpose; bytesOut = e.bytesOut; bytesIn = e.bytesIn; dataClass = e.dataClass; carriesPatientData = e.carriesPatientData
    }
}

/// The ledger lives in the vault of whoever is signed in. Appended before each request is sent.
public protocol LedgerPort: Sendable {
    func bind(_ vault: VaultPort?) async
    func append(_ entry: NewLedgerEntry) async
    func list() async -> [LedgerEntry]
}

// MARK: Models (ADR-06)

/// Model Readiness (PRV-07), in the plain terms the person can act on: Apple Intelligence needs a
/// supported device, has to be turned on in Settings, then downloads its model by itself.
public enum ModelAvailability: String, Sendable, CaseIterable {
    case available
    case downloading
    /// Apple Intelligence is off in Settings.
    case notEnabled
    /// This device can't run Apple Intelligence.
    case notEligible
    case unavailable
}

public enum InferenceSource: String, Sendable { case ON_DEVICE, IN_CLOUD }

/// Where one soft-question answer came from (the evidence trail labels each with it). PREPARED is
/// the demo pack: answered in advance for a synthetic patient. RULES: settled without a model.
public enum VerdictSource: String, Sendable, CaseIterable { case RULES, PREPARED, ON_DEVICE, FAMILY_DEVICE, IN_CLOUD }
public typealias VerdictSources = [String: VerdictSource]
/// Privacy Dial: the patient's setting is the judge's inference mode.
public enum PrivacyMode: String, Sendable { case DEVICE_ONLY, CLOUD_BACKUP }

/// Why a call didn't take the preferred route (content-free routing telemetry, PRV-13).
public enum RouteFallback: String, Sendable, CaseIterable { case none, timeout, busy, quota, malformed, unavailable, disabled, error }

public struct JudgeResult: Sendable {
    public let reply: JudgeReply
    public let source: InferenceSource?
    public var fallback: RouteFallback
    public var latencyMs: Int
    /// Hearth: the ladder rung that answered (nil = this device or the cloud, as before).
    public var rung: JudgeRung?
    /// Hearth: the family device's own audit readings by question hash, when it ran the audit (nil:
    /// not audited). A definite answer with no reading here fails closed to Unknown.
    public var audits: [String: JudgeReply]?
    public init(reply: JudgeReply, source: InferenceSource?, fallback: RouteFallback = .none, latencyMs: Int = 0, rung: JudgeRung? = nil,
                audits: [String: JudgeReply]? = nil) {
        self.reply = reply; self.source = source; self.fallback = fallback; self.latencyMs = latencyMs; self.rung = rung; self.audits = audits
    }
}

public struct JudgeOptions: Sendable, Equatable {
    /// Hybrid retry: ask the cloud model directly (ONLY_IN_CLOUD), for questions a device answered
    /// badly. Honoured only when the mode is CLOUD_BACKUP and the Remote Config kill switch allows it.
    public var cloud: Bool
    public init(cloud: Bool = false) { self.cloud = cloud }
}

public protocol JudgePort: Sendable {
    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode) async -> JudgeResult
    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, options: JudgeOptions) async -> JudgeResult
    /// On-device audit (InclusionDomain's Audit.swift): asks this device's model one question again
    /// with the stricter audit prompt, ONLY_ON_DEVICE whatever the dial says. nil where no on-device
    /// model can run it (then device answers are not audited).
    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async -> JudgeResult?
}

public extension JudgePort {
    /// A judge with no cloud path of its own cannot retry in the cloud: that call answers nothing.
    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, options: JudgeOptions) async -> JudgeResult {
        options.cloud ? JudgeResult(reply: .error(.sdk), source: nil, fallback: .unavailable) : await judge(summary, batch, mode)
    }

    /// A judge with no on-device audit of its own: its answers are not audited.
    func audit(_ summary: DeidentifiedSummary, _ question: JudgeQuestion) async -> JudgeResult? { nil }
}

/// What a device-only model call is for; each has its own structured (@Generable) reading.
public enum DeviceTask: String, Sendable, CaseIterable {
    case lens, interview, qa, crossroads, afterVisit, narrative, reportPhoto, pulse, relayJudge, agendaPolish
    /// Hearth: the audit of a relayed judge answer, for a family member (the audit reading's shape).
    case relayAudit
}

/// Always on-device, whatever the Privacy Dial says (Pathology Lens, interview, Trial Q&A). It can
/// never fall back to the cloud (ONLY_ON_DEVICE, on Apple's Foundation Models SystemLanguageModel). Text only on iOS: a photo is
/// read by PageReaderPort first.
public protocol DeviceModelPort: Sendable {
    func availability() async -> ModelAvailability
    /// Loads the model ahead of use (Foundation Models' prewarm), so the first answer comes sooner.
    func prewarm() async
    /// One guided-generation call; the reading comes back as JSON for the caller to validate.
    func generate(_ task: DeviceTask, _ prompt: String) async throws -> JSONValue
}

// MARK: Trials, relay, config, reports

public enum TrialsUnavailable: String, Sendable { case OFFLINE, NOT_PUBLISHED, INVALID, SCHEMA }

public struct InstalledBundle: Sendable, Equatable {
    public let version: Int, sha256: String, trials: Int, namedQuery: String, builtAt: String
    public init(version: Int, sha256: String, trials: Int, namedQuery: String, builtAt: String) {
        self.version = version; self.sha256 = sha256; self.trials = trials; self.namedQuery = namedQuery; self.builtAt = builtAt
    }
}

public enum TrialsSync: Sendable, Equatable {
    case ready(InstalledBundle, updated: Bool, stale: Bool)
    case unavailable(TrialsUnavailable)
}

public protocol TrialsPort: Sendable {
    func sync() async -> TrialsSync
    func programs() async -> [CriteriaProgram]
    /// The public demo pack for a bundle version (unvalidated JSON), or nil. Never throws.
    func demoPack(_ bundleVersion: Int) async -> JSONValue?
    /// Daily Pulse: the triage-program-1 in the loaded bundle (unvalidated), or nil. Never throws.
    func triageProgram() async -> JSONValue?
}

extension TrialsPort {
    public func triageProgram() async -> JSONValue? { nil }
}

public struct SealedBriefRef: Sendable { public let id: String, key: String, expiresAt: String
    public init(id: String, key: String, expiresAt: String) { self.id = id; self.key = key; self.expiresAt = expiresAt } }

public protocol BriefRelayPort: Sendable {
    func share(_ brief: JSONValue, ttlDays: Int) async throws -> SealedBriefRef
    func answers(id: String, key: String) async throws -> [JSONValue]
}

/// Remote Config (OPS-05): the values in force, already checked against their ranges.
public protocol ConfigPort: Sendable {
    func settings() -> RemoteSettings
    /// Fetches the latest template (at most hourly); never throws, the last values stay in force.
    func refresh() async
}

public extension ConfigPort {
    func cloudBackupEnabled() -> Bool { settings().cloudBackupEnabled }
    func shortlistSize() -> Int { settings().shortlistSize }
}

public enum ReportCategory: String, Sendable { case RULE, SITE, OTHER }

public protocol ReportsPort: Sendable {
    func send(nctId: String, category: ReportCategory, comment: String?) async throws
}

// MARK: Telemetry, pressure, notifications (PRV-13, ECO-04, ECO-02, MAT-07, TRI-06)

/// Content-free counters. Each send is one call through the egress module and one ledger entry.
public protocol TelemetryPort: Sendable {
    func routing(_ event: RoutingEvent) async
    func impact(_ event: ImpactEvent) async
}

public enum PressureSendResult: String, Sendable { case SENT, TOO_SOON, FAILED }

/// The Criteria Pressure Map: one category the device already randomized, and the public totals.
public protocol PressurePort: Sendable {
    func send(_ category: PressureCategory) async -> PressureSendResult
    func totals() async -> [String: Int]?
}

public enum NotificationAuth: String, Sendable { case allowed, provisional, denied, notAsked }

/// A reminder on this device. Its text never names a trial or a condition (PRV-11).
public struct LocalReminder: Sendable, Equatable {
    public let id: String
    /// Local calendar date and hour it fires.
    public let date: String
    public let hour: Int
    public let body: String
    public init(id: String, date: String, hour: Int, body: String) { self.id = id; self.date = date; self.hour = hour; self.body = body }
}

public protocol NotificationsPort: Sendable {
    func authorization() async -> NotificationAuth
    /// Provisional: delivered quietly to Notification Center, without asking.
    func requestAuthorization(provisional: Bool) async -> NotificationAuth
    func schedule(_ reminder: LocalReminder) async -> Bool
    func cancel(_ ids: [String]) async
    /// Panic Wipe: pending and delivered notifications.
    func removeAll() async
    /// Amendment Watch: the quiet copy only, never a trial or a group.
    func postQuietUpdate(_ body: String) async
    func scheduleDaily(id: String, hour: Int, minute: Int, body: String) async -> Bool
    /// One quiet notification at an exact moment (calm mode's reminder). False when unsupported.
    func scheduleAt(id: String, at: Date, body: String) async -> Bool
    /// Hearth: the quiet notice for a new circle alert ("Rosa may need a call."). A tap opens the
    /// Family circle (`circleAlertOpen`), where the alert has its Call the clinic button.
    func postCircleAlert(_ body: String) async
}

/// What a circle alert's notice carries so a tap opens the Family circle (userInfo["open"]).
public let circleAlertOpen = "circle"

extension NotificationsPort {
    public func scheduleAt(id: String, at: Date, body: String) async -> Bool { false }
    /// An adapter without its own circle notice posts the quiet update.
    public func postCircleAlert(_ body: String) async { await postQuietUpdate(body) }

    /// Daily Pulse: one repeating local reminder at `hour`:`minute` with quiet text. False when the
    /// adapter has no repeating reminders.
    public func scheduleDaily(id: String, hour: Int, minute: Int, body: String) async -> Bool { false }
}

/// The Cloud Messaging topic every device shares (`bundle-oncology-us`): data-only, no content.
public protocol PushPort: Sendable {
    func setSubscribed(_ on: Bool) async
}

/// Device preferences (not health data): stay on the device, never in the vault.
public protocol PreferencesPort: Sendable {
    func bool(_ key: String) -> Bool?
    func set(_ key: String, _ value: Bool?)
    func string(_ key: String) -> String?
    func set(_ key: String, _ value: String?)
}

public enum PreferenceKey {
    public static let telemetry = "pref.telemetry"
    public static let impact = "pref.impact"
    public static let amendmentWatch = "pref.amendmentWatch"
    public static let lastQuietNotice = "pref.lastQuietNotice"
}

/// The words a notification may use, from the catalog; the controller never writes copy itself.
public struct NotificationCopy: Sendable {
    public let quiet: String
    public let reminder: String
    public init(quiet: String, reminder: String) { self.quiet = quiet; self.reminder = reminder }
}

// MARK: Device lock and connectivity (PRV-09, PRV-04)

public enum LockKind: String, Sendable { case faceID, touchID, opticID, passcode, none }

public protocol DeviceLockPort: Sendable {
    /// What unlocking uses on this device; `.none` when no passcode is set.
    func kind() -> LockKind
    func authenticate(_ reason: String) async -> Bool
}

public protocol ConnectivityPort: Sendable {
    /// `true` while any network path is usable, `false` in airplane mode or with no signal.
    func updates() -> AsyncStream<Bool>
}

public protocol Clock: Sendable {
    func nowIso() -> String
    func today() -> String
}

public struct SystemClock: Clock {
    public init() {}
    public func nowIso() -> String { ISO8601DateFormatter().string(from: Date()) }
    public func today() -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

// MARK: - Health records on the phone (REC-01: Apple Health Records)

public enum MedicalRecordsStatus: Sendable { case available, unavailable }

/**
 Read-only access to the phone's clinical records (FHIR R4). Records are read on the device and go
 through the same mapper as any import; nothing is uploaded.
 */
public protocol MedicalRecordsPort: Sendable {
    func status() -> MedicalRecordsStatus
    /// Shows the system's access sheet. HealthKit never says whether reading was allowed.
    func requestAccess() async -> Bool
    /// The resources as a JSON array.
    func read() async throws -> String
}
