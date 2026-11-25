package app.inclusion

import android.content.Context
import android.content.Intent
import androidx.activity.result.contract.ActivityResultContract
import app.inclusion.application.AppConfig
import app.inclusion.application.AuthPort
import app.inclusion.application.BindableLedger
import app.inclusion.application.BriefRelayPort
import app.inclusion.application.ConfigPort
import app.inclusion.application.DeviceModelPort
import app.inclusion.application.InferenceSource
import app.inclusion.application.InstalledBundle
import app.inclusion.application.JudgePort
import app.inclusion.application.JudgeResult
import app.inclusion.application.LedgerEntry
import app.inclusion.application.ModelAvailability
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PatientController
import app.inclusion.application.PatientServices
import app.inclusion.application.Phi
import app.inclusion.application.PortalPort
import app.inclusion.application.PrivacyMode
import app.inclusion.application.ReportCategory
import app.inclusion.application.ReportsPort
import app.inclusion.application.SealedBriefRef
import app.inclusion.application.SessionUser
import app.inclusion.application.TrialsPort
import app.inclusion.application.TrialsSync
import app.inclusion.application.VaultPort
import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeReply
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import java.io.File

/** The real app with fakes instead of Firebase: every screen renders on the JVM (Robolectric). */
class TestApp : InclusionApplication() {
    var signedIn: SessionUser? = SessionUser("u1", anonymous = false)
    var deviceModel = ModelAvailability.AVAILABLE
    var config = AppConfig()
    /** What the public test explainer answers (null: the glossary entry). */
    var explanation: app.inclusion.application.Explanation? = null
    /** The patient portal stand-in: the synthetic sample patient's records. */
    var portalOpened = 0
    val portal = object : PortalPort {
        override val name = "SMART Health IT"
        override val synthetic = true
        override suspend fun begin(): String { portalOpened++; return "https://portal.example/authorize?state=s" }
        override suspend fun complete(redirect: String): String =
            AssetRecords(this@TestApp).sample("rosa")!!.bundle["entry"]!!.let { e -> JsonArray((e as JsonArray).map { it.jsonObject["resource"]!! }).toString() }
        override fun isOwnRedirect(redirect: String) = true
        override fun cancel() {}
    }

    override fun wire() {
        val vaults = HashMap<String, VaultPort>()
        auth = object : AuthPort {
            override val current get() = signedIn
            override fun observe(listener: (SessionUser?) -> Unit): () -> Unit { listener(signedIn); return {} }
            override suspend fun startDemo() = SessionUser("demo", true)
            override suspend fun endDemo() {}
            override suspend fun signInEmail(email: String, password: String) = SessionUser("u1", false)
            override suspend fun createAccount(email: String, password: String) = SessionUser("u1", false)
            override suspend fun sendPasswordReset(email: String) {}
            override suspend fun signInGoogle(activity: Any) = SessionUser("u1", false)
            override suspend fun signInApple(activity: Any) = SessionUser("u1", false)
            override suspend fun sendPhoneCode(activity: Any, e164: String) = "v"
            override suspend fun confirmPhoneCode(verificationId: String, code: String) = SessionUser("u1", false)
            override suspend fun signOut() {}
            override fun setLanguage(language: String) {}
        }
        medicalPermissionContract = object : ActivityResultContract<Set<String>, Set<String>>() {
            override fun createIntent(context: Context, input: Set<String>) = Intent()
            override fun parseResult(resultCode: Int, intent: Intent?) = emptySet<String>()
        }
        val programs = fixtures()
        patient = PatientController(
            PatientServices(
                openVault = { owner -> vaults.getOrPut(owner) { MemoryVault() } },
                ledger = MemoryLedger(),
                trials = object : TrialsPort {
                    override suspend fun sync() = TrialsSync.Ready(InstalledBundle(3, "a".repeat(64), programs.size, "oncology-us", "2026-11-14T00:00:00Z"), true, false)
                    override suspend fun programs() = programs
                    override suspend fun demoPack(bundleVersion: Int): JsonElement? = null
                },
                judge = object : JudgePort {
                    override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode): JudgeResult {
                        val arr = buildJsonArray { for (q in batch.questions) add(buildJsonObject { put("id", q.label); put("verdict", "UNKNOWN"); put("facts", JsonArray(emptyList())) }) }
                        return JudgeResult(JudgeReply.Text(arr.toString()), InferenceSource.ON_DEVICE)
                    }
                },
                device = object : DeviceModelPort {
                    override suspend fun availability() = deviceModel
                    override suspend fun download(onProgress: (Long) -> Unit) = deviceModel
                    override suspend fun readText(prompt: Phi<String>) = "{}"
                    override suspend fun readImage(prompt: String, image: Phi<Any>) = """{"facts":[]}"""
                },
                relay = object : BriefRelayPort {
                    override suspend fun share(brief: Phi<JsonElement>, ttlDays: Int) = SealedBriefRef("id", "key", "2026-11-22T00:00:00Z")
                    override suspend fun answers(id: String, key: String) = emptyList<JsonElement>()
                },
                reports = object : ReportsPort { override suspend fun send(nctId: String, category: ReportCategory, comment: String?) {} },
                config = object : ConfigPort {
                    override fun cloudBackupEnabled() = config.cloudBackupEnabled
                    override fun shortlistSize() = config.shortlistSize
                    override suspend fun refresh() {}
                    override fun current() = config
                },
                data = AssetRecords(this),
                clock = systemClock,
                preferences = devicePrefs,
                foreground = foreground.state,
                appVersion = "0.0.1",
                portal = portal,
            ),
            scope,
        )
        results = app.inclusion.application.ResultsController(
            patient,
            app.inclusion.application.ResultsServices(
                explainer = object : app.inclusion.application.TestExplainerPort {
                    override suspend fun explain(prompt: app.inclusion.domain.results.PublicTestPrompt, allowCloud: Boolean) = explanation
                    override suspend fun explain(prompt: app.inclusion.records.PublicDrugPrompt, allowCloud: Boolean) = explanation
                }.also { publicExplainer = it },
                device = object : DeviceModelPort {
                    override suspend fun availability() = deviceModel
                    override suspend fun download(onProgress: (Long) -> Unit) = deviceModel
                    override suspend fun readText(prompt: Phi<String>) = "{}"
                    override suspend fun readImage(prompt: String, image: Phi<Any>) = "{}"
                },
                data = AssetRecords(this),
                clock = systemClock,
                terms = { reportGlossary },
            ),
        )
    }

    private fun fixtures(): List<CriteriaProgram> {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "packages/conformance/fixtures").isDirectory) dir = dir.parentFile
        val f = File(dir ?: error("conformance not found"), "packages/conformance/fixtures")
        return f.listFiles { x -> x.name.endsWith(".json") && !x.name.contains("duplicate") }!!.sorted()
            .map { Decode.program(Json.parseToJsonElement(it.readText()).jsonObject) }
    }
}

class MemoryVault : VaultPort {
    private val map = HashMap<String, JsonElement>()
    override suspend fun get(key: String) = map[key]
    override suspend fun set(key: String, value: JsonElement) { map[key] = value }
    override suspend fun delete(key: String) { map.remove(key) }
    override suspend fun wipe() = map.clear()
}

class MemoryLedger : BindableLedger {
    private val entries = ArrayList<LedgerEntry>()
    override suspend fun bind(vault: VaultPort?) { entries.clear() }
    override suspend fun append(entry: NewLedgerEntry) { entries += LedgerEntry("${entries.size}", "2026-11-15T10:00:00Z", entry.host, entry.purpose, entry.bytesOut, entry.bytesIn, entry.dataClass, entry.carriesPatientData) }
    override suspend fun list() = entries.toList()
    override fun subscribe(listener: () -> Unit): () -> Unit = {}
}
