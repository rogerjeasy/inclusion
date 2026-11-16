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
}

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
}

public enum DataClass: String, Sendable { case PUBLIC, DEIDENTIFIED, ENCRYPTED, NONE }

public enum LedgerPurpose: String, Sendable {
    case TRIAL_LIST_CHECK, TRIAL_LIST_DOWNLOAD, MODEL_ON_DEVICE, MODEL_CLOUD_BACKUP, MODEL_DOWNLOAD
    case BRIEF_UPLOAD, BRIEF_ANSWERS, BRIEF_DELETE, RECORDS_PORTAL, PROBLEM_REPORT, REMOTE_CONFIG, SIGN_IN, APP_CHECK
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

public enum ModelAvailability: String, Sendable { case available, downloadable, downloading, unavailable, unsupported }
public enum InferenceSource: String, Sendable { case ON_DEVICE, IN_CLOUD }
/// Privacy Dial: the patient's setting is the judge's inference mode.
public enum PrivacyMode: String, Sendable { case DEVICE_ONLY, CLOUD_BACKUP }

public struct JudgeResult: Sendable {
    public let reply: JudgeReply
    public let source: InferenceSource?
    public init(reply: JudgeReply, source: InferenceSource?) { self.reply = reply; self.source = source }
}

public protocol JudgePort: Sendable {
    func judge(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode) async -> JudgeResult
}

/// Always on-device, whatever the Privacy Dial says (Pathology Lens). Text only on iOS.
public protocol DeviceModelPort: Sendable {
    func availability() async -> ModelAvailability
    func readText(_ prompt: String) async throws -> String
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
}

public struct SealedBriefRef: Sendable { public let id: String, key: String, expiresAt: String
    public init(id: String, key: String, expiresAt: String) { self.id = id; self.key = key; self.expiresAt = expiresAt } }

public protocol BriefRelayPort: Sendable {
    func share(_ brief: JSONValue, ttlDays: Int) async throws -> SealedBriefRef
    func answers(id: String, key: String) async throws -> [JSONValue]
}

public protocol ConfigPort: Sendable {
    func cloudBackupEnabled() -> Bool
    func shortlistSize() -> Int
    func refresh() async
}

public enum ReportCategory: String, Sendable { case RULE, SITE, OTHER }

public protocol ReportsPort: Sendable {
    func send(nctId: String, category: ReportCategory, comment: String?) async throws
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
