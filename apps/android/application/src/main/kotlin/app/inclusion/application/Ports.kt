// Ports the patient side needs from infrastructure (mirror apps/web/src/application/patient/ports.ts
// and session/types.ts). The application decides; infra stores, encrypts, talks to the model and
// records every network request in the privacy ledger.
package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeError
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.JudgeReply
import app.inclusion.domain.hearth.JudgeRung
import kotlinx.serialization.json.JsonElement

// ---------- Session (AGENTS.md §2) ----------

data class SessionUser(
    val uid: String,
    /** The demo: an anonymous user with a synthetic patient only. */
    val anonymous: Boolean,
    val email: String? = null,
    val phone: String? = null,
    val name: String? = null,
)

/** Auth error codes; the UI shows `errors_<code>` and never reveals whether an email has an account. */
enum class AuthError(val key: String) {
    INVALID_CREDENTIALS("invalid_credentials"), INVALID_EMAIL("invalid_email"), WEAK_PASSWORD("weak_password"),
    EMAIL_IN_USE("email_in_use"), OTHER_PROVIDER("account_exists_with_other_provider"), POPUP_CLOSED("popup_closed"),
    PROVIDER_UNAVAILABLE("provider_unavailable"), INVALID_PHONE("invalid_phone"), INVALID_CODE("invalid_code"),
    CODE_EXPIRED("code_expired"), INVALID_LINK("invalid_link"), CAPTCHA_FAILED("captcha_failed"),
    TOO_MANY_REQUESTS("too_many_requests"), NETWORK("network"), UNKNOWN("unknown"),
}

class AuthException(val error: AuthError) : Exception(error.key)

/** Only the auth adapter talks to Firebase Auth (AGENTS.md §2.8). */
interface AuthPort {
    val current: SessionUser?
    fun observe(listener: (SessionUser?) -> Unit): () -> Unit

    /** Every demo is its own instance: ends any session, then signs in anonymously. */
    suspend fun startDemo(): SessionUser

    /** Ends the demo and deletes its anonymous user. */
    suspend fun endDemo()
    suspend fun signInEmail(email: String, password: String): SessionUser
    suspend fun createAccount(email: String, password: String): SessionUser
    suspend fun sendPasswordReset(email: String)

    /** Google through Credential Manager; [activity] is the Android context the UI passes. */
    suspend fun signInGoogle(activity: Any): SessionUser
    suspend fun signInApple(activity: Any): SessionUser

    /** Sends an SMS code; returns a verification id. */
    suspend fun sendPhoneCode(activity: Any, e164: String): String
    suspend fun confirmPhoneCode(verificationId: String, code: String): SessionUser
    suspend fun signOut()
    fun setLanguage(language: String)
}

// ---------- Vault (PRV-09) ----------

/** Encrypted local store for everything private. One vault per signed-in user or demo instance. */
interface VaultPort {
    suspend fun get(key: String): JsonElement?
    suspend fun set(key: String, value: JsonElement)
    suspend fun delete(key: String)

    /** Panic Wipe (PRV-10): deletes the key first, then the store. */
    suspend fun wipe()
}

// ---------- Privacy ledger (PRV-03) ----------

enum class DataClass { PUBLIC, DEIDENTIFIED, ENCRYPTED, NONE }

enum class LedgerPurpose {
    TRIAL_LIST_CHECK, TRIAL_LIST_DOWNLOAD, MODEL_ON_DEVICE, MODEL_CLOUD_BACKUP, MODEL_DOWNLOAD,
    BRIEF_UPLOAD, BRIEF_ANSWERS, BRIEF_DELETE, RECORDS_PORTAL, PROBLEM_REPORT, REMOTE_CONFIG, SIGN_IN, APP_CHECK,
    PRESSURE_REPORT, PRESSURE_MAP,
    /** Amendment Watch: subscribing to the one topic every device shares (TRI-06). */
    PUSH_TOPIC,
    /** Content-free routing counts (PRV-13) and public impact counters (ECO-04). */
    ROUTING_TELEMETRY, IMPACT_COUNT,
    /** RBC-06: the public test explainer (a test's public name only; PREFER_IN_CLOUD). */
    MODEL_PUBLIC_EXPLAINER,
    /** Visit Loop: the public drug explainer (a medicine's public name only; PREFER_IN_CLOUD). */
    MODEL_PUBLIC_DRUG_EXPLAINER,
    /** Hearth (PRV-14): pairing, encrypted shared updates, the relay to and from a family device. */
    HEARTH_PAIRING, HEARTH_SYNC, HEARTH_RELAY_REQUEST, HEARTH_RELAY_VERDICTS, HEARTH_RELAY_SERVE,
    /** Hearth: setting up a direct, encrypted link to a family device (signals and the STUN lookup). */
    HEARTH_DIRECT,
    /** Hearth push: this device's Cloud Messaging token under a random slot, and a content-free ping. */
    HEARTH_PUSH_REGISTRATION, HEARTH_PUSH_PING,
}

data class LedgerEntry(
    val id: String,
    val at: String,
    /** Destination host; "this device" for on-device model calls. */
    val host: String,
    val purpose: LedgerPurpose,
    val bytesOut: Long,
    val bytesIn: Long,
    val dataClass: DataClass,
    val carriesPatientData: Boolean,
)

data class NewLedgerEntry(
    val host: String,
    val purpose: LedgerPurpose,
    val bytesOut: Long,
    val bytesIn: Long,
    val dataClass: DataClass,
    val carriesPatientData: Boolean,
)

interface LedgerPort {
    /** Appends before the request is sent. */
    suspend fun append(entry: NewLedgerEntry)
    suspend fun list(): List<LedgerEntry>
    fun subscribe(listener: () -> Unit): () -> Unit
}

// ---------- Models (ADR-06: two ports, deliberately) ----------

enum class ModelAvailability { AVAILABLE, DOWNLOADABLE, DOWNLOADING, UNAVAILABLE, UNSUPPORTED }

enum class InferenceSource { ON_DEVICE, IN_CLOUD }

/**
 * Where one soft-question answer came from (the evidence trail labels each with it). PREPARED is
 * the demo pack: answered in advance for a synthetic patient. RULES: settled without a model.
 */
enum class VerdictSource { RULES, PREPARED, ON_DEVICE, FAMILY_DEVICE, IN_CLOUD }

typealias VerdictSources = Map<String, VerdictSource>

/** Privacy Dial (PRV-01): the patient's setting is the judge's inference mode. */
enum class PrivacyMode { DEVICE_ONLY, CLOUD_BACKUP }

/**
 * Why a model call did not answer (PLT-02). BUSY is retried with backoff; QUOTA, BATTERY and
 * BACKGROUND pause the screening cleanly so it resumes later; the rest fail closed to Unknown.
 */
enum class ModelFault { TIMEOUT, BUSY, QUOTA, BATTERY, BACKGROUND, UNAVAILABLE, ERROR }

data class JudgeResult(
    val reply: JudgeReply,
    val source: InferenceSource?,
    val fault: ModelFault? = null,
    /** Hearth: the rung of the privacy ladder that answered (null without a family circle). */
    val rung: JudgeRung? = null,
    /**
     * Hearth: the family device's own audit readings by question hash, when it ran the audit
     * (null: not audited). A definite answer with no reading here fails closed to Unknown.
     */
    val audits: Map<String, JudgeReply>? = null,
)

/** The judge's prompt can only be built from a DeidentifiedSummary and public questions. */
interface JudgePort {
    suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult

    /**
     * Hybrid retry: asks the cloud model directly (ONLY_IN_CLOUD) for questions a device answered
     * badly. Honoured only when [mode] is CLOUD_BACKUP and the Remote Config kill switch allows it;
     * otherwise, and by default, nothing is sent and the result has no source.
     */
    suspend fun judgeInCloud(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult =
        JudgeResult(JudgeReply.Error(JudgeError.SDK), null, ModelFault.UNAVAILABLE)

    /**
     * On-device audit (the domain's Audit.kt): asks this device's model one question again with the
     * stricter audit prompt, ONLY_ON_DEVICE whatever the dial says. Null, the default, where no
     * on-device model can run it (then device answers are not audited).
     */
    suspend fun audit(summary: DeidentifiedSummary, question: JudgeQuestion): JudgeResult? = null

    /** Loads the on-device model before a screening, so the first question isn't slow (PLT-02). */
    suspend fun warmUp() {}
}

/** Always ONLY_ON_DEVICE, whatever the Privacy Dial says (Pathology Lens, Report Snap). */
interface DeviceModelPort {
    suspend fun availability(): ModelAvailability
    suspend fun download(onProgress: (Long) -> Unit): ModelAvailability

    /** Reads private text on the device. Throws when no on-device model is available. */
    suspend fun readText(prompt: Phi<String>): String

    /**
     * Reads a photo of a report on the device (Report Snap). [image] wraps an
     * android.graphics.Bitmap; the prompt itself is public.
     */
    suspend fun readImage(prompt: String, image: Phi<Any>): String
}

// ---------- Trial bundle ----------

enum class TrialsUnavailable { OFFLINE, NOT_PUBLISHED, INVALID, SCHEMA }

data class InstalledBundle(val version: Int, val sha256: String, val trials: Int, val namedQuery: String, val builtAt: String)

sealed interface TrialsSync {
    data class Ready(val bundle: InstalledBundle, val updated: Boolean, val stale: Boolean) : TrialsSync
    data class Unavailable(val reason: TrialsUnavailable) : TrialsSync
}

interface TrialsPort {
    suspend fun sync(): TrialsSync
    suspend fun programs(): List<CriteriaProgram>

    /** The public demo pack for a bundle version (unvalidated JSON), or null. Never throws. */
    suspend fun demoPack(bundleVersion: Int): JsonElement?

    /** Daily Pulse: the triage-program-1 in the loaded bundle (unvalidated), or null. Never throws. */
    suspend fun triageProgram(): JsonElement? = null
}

// ---------- Encrypted brief relay (CARE-02/03) ----------

data class SealedBriefRef(val id: String, val key: String, val expiresAt: String)

interface BriefRelayPort {
    /** Encrypts on the device and uploads ciphertext only. */
    suspend fun share(brief: Phi<JsonElement>, ttlDays: Int): SealedBriefRef

    /** Decrypts every answer the care team sent for this brief (unvalidated JSON). */
    suspend fun answers(id: String, key: String): List<JsonElement>
}

// ---------- Remote Config (OPS-05) ----------

interface ConfigPort {
    fun cloudBackupEnabled(): Boolean
    fun shortlistSize(): Int
    suspend fun refresh()

    /** Every key at once (C4), already bounded. */
    fun current(): AppConfig = AppConfig(cloudBackupEnabled = cloudBackupEnabled(), shortlistSize = shortlistSize()).bounded()
}

// ---------- Problem reports (OPS-02) ----------

enum class ReportCategory { RULE, SITE, OTHER }

interface ReportsPort {
    suspend fun send(nctId: String, category: ReportCategory, comment: String?)
}

/** A clock, so the use cases are testable. */
interface Clock {
    fun nowIso(): String
    fun today(): String
}

// ---------- Medical records on the phone (REC-02: Health Connect) ----------

enum class MedicalRecordsStatus { AVAILABLE, NEEDS_UPDATE, UNAVAILABLE, NO_MEDICAL_RECORDS }

/**
 * Read-only access to the phone's medical records (FHIR R4). Records are read on the device and go
 * through the same mapper as any import; nothing is uploaded.
 */
interface MedicalRecordsPort {
    fun status(): MedicalRecordsStatus
    /** The read permissions Inclusion asks for. */
    val readPermissions: Set<String>
    suspend fun grantedPermissions(): Set<String>
    /**
     * The resources as a JSON array. [syntheticOnly] reads only Inclusion's own synthetic data
     * source (the demo may never read real records).
     */
    suspend fun read(syntheticOnly: Boolean): String
    /** Debug builds only: the permission needed to add synthetic records, else null. */
    val syntheticWritePermission: String?
    /** Debug builds only: writes a synthetic patient's supported resources; returns how many. */
    suspend fun loadSynthetic(resources: List<String>): Int
}

// ---------- Patient portal (REC-03: SMART on FHIR) ----------

/** Why connecting a patient portal brought no records; the UI shows each with a plain next step. */
enum class PortalError { CANCELLED, DENIED, EXPIRED, OFFLINE, NO_BROWSER, FAILED, NOTHING_FOUND, DEMO_ONLY }

class PortalException(val error: PortalError) : Exception(error.name)

/**
 * A SMART on FHIR standalone patient launch (authorization code + PKCE). The records come straight
 * from the provider to this device, read with the patient's own access token, which is kept in
 * memory for that one read and never stored or logged. Every request is in the privacy ledger.
 */
interface PortalPort {
    /** The portal's name, kept with the facts as their source (stays on the device). */
    val name: String

    /** A test server with synthetic patients only: the one kind a demo may use (AGENTS.md §2.4). */
    val synthetic: Boolean

    /**
     * Finds the portal's sign-in and prepares a new PKCE verifier and state. Returns the sign-in
     * URL to open in the browser. Throws [PortalException].
     */
    suspend fun begin(): String

    /**
     * Finishes from the portal's redirect: checks the state, trades the code for a token and reads
     * the patient's resources. Returns them as a JSON array. Throws [PortalException].
     */
    suspend fun complete(redirect: String): String

    /**
     * True only when a sign-in is pending and [redirect] carries its state. Any app can open the
     * redirect address, so a redirect that fails this check is ignored rather than ending the
     * patient's sign-in.
     */
    fun isOwnRedirect(redirect: String): Boolean

    /** Forgets a pending sign-in (the browser was closed, or the workspace changed). */
    fun cancel()
}
