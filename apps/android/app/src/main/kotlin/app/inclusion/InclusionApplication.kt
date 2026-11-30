// Composition root: wires domain, records, application and infra (the only place that knows every
// layer). Screens get the PatientController and the AuthPort, never an SDK. Tests replace wire()
// with fakes (no Firebase), so every screen can be rendered on the JVM.
package app.inclusion

import android.app.Application
import android.app.LocaleManager
import android.content.Context
import android.os.Build
import android.os.LocaleList
import androidx.activity.result.contract.ActivityResultContract
import app.inclusion.application.AuthPort
import app.inclusion.application.Clock
import app.inclusion.application.DeviceModelPort
import app.inclusion.application.ModelAvailability
import app.inclusion.application.Phi
import app.inclusion.application.PulseController
import app.inclusion.application.MedicalRecordsPort
import app.inclusion.application.PatientController
import app.inclusion.application.PatientServices
import app.inclusion.application.RecordsData
import app.inclusion.application.ResultsController
import app.inclusion.application.ResultsServices
import app.inclusion.infra.createInfra
import app.inclusion.records.DrugTable
import app.inclusion.records.Glossary
import app.inclusion.records.ReportGlossary
import app.inclusion.records.SamplePatient
import app.inclusion.records.Samples
import app.inclusion.records.ZipIndex
import app.inclusion.system.AppLock
import app.inclusion.system.ForegroundTracker
import app.inclusion.system.Notifications
import app.inclusion.system.ResultsCheck
import app.inclusion.system.ScreeningService
import app.inclusion.system.SharedPrefsPreferences
import app.inclusion.system.Watch
import app.inclusion.system.WorkPulseReminders
import app.inclusion.system.WorkReminders
import app.inclusion.domain.pulse.TriageProgramJson
import kotlinx.serialization.json.Json
import app.inclusion.ui.ThemeChoice
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate

open class InclusionApplication : Application() {
    lateinit var auth: AuthPort
    lateinit var patient: PatientController
    /** Visit Loop: visits, the agenda, the After-Visit Summary and the proactive Door Check. */
    lateinit var visits: app.inclusion.application.VisitLoopController
    /** Results Before the Call: the new-results inbox on top of the patient workspace. */
    lateinit var results: ResultsController
    /** Daily Pulse, on the same workspace as [patient]. */
    lateinit var pulse: PulseController
    /** The device-only model for Daily Pulse (wire() sets it; tests may leave it unavailable). */
    protected var pulseDevice: DeviceModelPort? = null
    /** The public explainer (PREFER_IN_CLOUD, public text only) for Visit Loop's drug questions. */
    protected var publicExplainer: app.inclusion.application.TestExplainerPort? = null

    /** Hearth, the family circle (PRV-14); null where the platform services don't provide one. */
    var hearth: app.inclusion.application.HearthController? = null
    /** A screen a notification asked to open (a circle alert opens the Family circle), then cleared. */
    val openRequest = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    /** The vault of the open workspace, for Hearth sharing (only into the circle bound to it). */
    @Volatile private var workspaceVault: app.inclusion.application.VaultPort? = null
    lateinit var preferences: Preferences
    /** Opt-ins and the app lock, on this device (not health data). */
    lateinit var devicePrefs: SharedPrefsPreferences
    lateinit var lock: AppLock
    /** The phone's medical records (Health Connect). */
    var medicalRecords: MedicalRecordsPort? = null
    /** Health Connect's permission request, used by the Records screen. */
    lateinit var medicalPermissionContract: ActivityResultContract<Set<String>, Set<String>>
    val foreground = ForegroundTracker()
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    /** The plain-language glossary's term patterns (shared with web and iOS). */
    val glossary: Glossary by lazy { Glossary.parse(assets.open("glossary.json").use { String(it.readBytes()) }) }

    /** The glossary plus radiology and pathology words, for reading reports. */
    val reportGlossary: ReportGlossary by lazy { ReportGlossary(glossary) }

    override fun onCreate() {
        super.onCreate()
        preferences = Preferences(this)
        devicePrefs = SharedPrefsPreferences(this)
        lock = AppLock(devicePrefs)
        foreground.install()
        lock.install()
        Notifications.setUp(this)
        wire()
        visits = app.inclusion.application.VisitLoopController(
            patient,
            patient.services,
            contributors = listOf(
                app.inclusion.application.dailyPulseAgenda,
                app.inclusion.application.resultsAgenda { results },
            ),
            // "What is capecitabine?": the same public, cloud-preferring explainer as Results'.
            explainer = publicExplainer,
        )
        pulse = PulseController(
            patient,
            pulseDevice ?: NoDeviceModel,
            systemClock,
            requireNotNull(TriageProgramJson.parse(Json.parseToJsonElement(assets.open("triage-program-1.json").use { String(it.readBytes()) }))),
            scope,
            WorkPulseReminders(this),
            bundledSource = pulseProgram,
        )
        hearth?.let(::linkPulseToCircle)
        patient.start()
        auth.observe { user -> patient.bindSession(user) }
        auth.setLanguage(resources.configuration.locales[0].language)
        keepScreeningInForeground()
        keepResultsCheck()
    }

    /** Builds the real adapters; tests override this with fakes. */
    @OptIn(kotlinx.coroutines.FlowPreview::class)
    protected open fun wire() {
        val infra = createInfra(this, BuildConfig.PUBLIC_APP_URL, AppCheckSetup::install, allowSyntheticHealthWrite = BuildConfig.DEBUG)
        medicalPermissionContract = infra.medicalPermissionContract
        medicalRecords = infra.medical
        publicExplainer = infra.explainer
        auth = infra.auth
        pulseDevice = infra.device
        pulseProgram = { infra.trials.triageProgram() }
        // A topic ping (Amendment Watch) wakes a background sync; nothing else is in the message.
        infra.onBundlePing { Watch.enqueue(this) }
        patient = PatientController(
            PatientServices(
                openVault = infra.openVault,
                ledger = infra.ledger,
                trials = infra.trials,
                judge = infra.judge,
                device = infra.device,
                relay = infra.relay,
                reports = infra.reports,
                config = infra.config,
                medical = infra.medical,
                portal = infra.portal,
                data = AssetRecords(this),
                clock = systemClock,
                foreground = foreground.state,
                telemetry = infra.telemetry,
                pressure = infra.pressure,
                push = infra.push,
                reminders = WorkReminders(this),
                ocr = infra.ocr,
                preferences = devicePrefs,
                random = infra.random,
                appVersion = BuildConfig.VERSION_NAME,
            ),
            scope,
        )
        results = ResultsController(
            patient,
            ResultsServices(
                explainer = infra.explainer,
                portal = infra.resultsPortal,
                medical = infra.medical,
                device = infra.device,
                ocr = infra.ocr,
                data = AssetRecords(this),
                clock = systemClock,
                terms = { reportGlossary },
                reminders = WorkReminders(this),
                foreground = foreground.state,
            ),
        )
        // Hearth: the open workspace's circle follows the patient's vault, and judge calls go down
        // the privacy ladder (a family device before any cloud).
        // Hearth push: a generic notice when the app is closed (device-wide switch, off by default).
        val push = hearthPush(infra)
        val circle = app.inclusion.application.HearthController(
            infra.hearthCrypto,
            infra.hearthMailbox ?: app.inclusion.infra.MemoryMailbox(infra.ledger),
            infra.device,
            scope,
            direct = infra.directLinks,
            push = push,
            // A new alert from someone else: one quiet notice; a tap opens the circle's alerts.
            onAlert = { name -> app.inclusion.system.HearthPushNotice.showAlert(this, name) },
        )
        hearth = circle
        patient.judgeRouter = circle
        patient.onWorkspace = { v -> workspaceVault = v; scope.launch { circle.bind(v) } }
        // The patient's own device shares facts, results and the screening summary with the circle,
        // a moment after they change (as the web does), and only into the circle of the workspace they come from.
        scope.launch {
            kotlinx.coroutines.flow.combine(patient.view, circle.ui) { v, h ->
                val m = h.membership
                // Off: nothing is shared (setSharing withdrew it); back on, this emits again and shares it all.
                if (!v.ready || m == null || m.keys.role != app.inclusion.domain.hearth.CircleRole.owner || !m.share) null
                else m.keys.circle to app.inclusion.application.HearthShare.snapshot(v, v.screening.stats?.judgedOnFamily ?: 0)
            }.distinctUntilChanged().debounce(1_500).collect { s -> if (s != null) circle.share(s.second, workspaceVault) }
        }
    }

    /** Daily Pulse → Hearth. Runs after [pulse] exists: wire() runs before it is created. */
    @OptIn(kotlinx.coroutines.FlowPreview::class)
    private fun linkPulseToCircle(circle: app.inclusion.application.HearthController) {
        // A red check-in sends the family circle one quiet alert.
        pulse.onRedFlag = { scope.launch { circle.publishCircleAlert("RED_FLAG", "hearth.alertMsg.redFlag", emptyMap()) } }
        // The last two weeks of check-ins (levels and ratings, never words).
        scope.launch {
            kotlinx.coroutines.flow.combine(pulse.view, circle.ui) { p, h ->
                val m = h.membership
                if (!p.ready || m == null || m.keys.role != app.inclusion.domain.hearth.CircleRole.owner || !m.sharePulse) null
                else m.keys.circle to app.inclusion.application.HearthShare.pulseDays(p.state.checkins, p.today)
            }.distinctUntilChanged().debounce(1_500).collect { s -> if (s != null) circle.sharePulse(s.second, workspaceVault) }
        }
    }

    /** Hearth push from the infra adapters; null where they are missing. */
    private fun hearthPush(infra: app.inclusion.infra.Infra): app.inclusion.application.HearthPush? {
        val messaging = infra.hearthPushMessaging ?: return null
        val store = infra.hearthPushStore ?: return null
        val switch = object : app.inclusion.application.PushSwitchPort {
            override var on: Boolean
                get() = devicePrefs.bool(HEARTH_PUSH_PREF) == true
                set(v) { devicePrefs.setBool(HEARTH_PUSH_PREF, v); infra.hearthPushInUse(v) }
        }
        infra.hearthPushInUse(switch.on)
        val push = app.inclusion.application.HearthPush(infra.hearthCrypto, app.inclusion.application.HearthPushServices(messaging, store, switch))
        infra.onHearthPush(
            // The open app shows new alerts itself.
            onPush = { if (!foreground.state.value) app.inclusion.system.HearthPushNotice.show(this) },
            onNewToken = { push.tokenChanged() },
        )
        return push
    }

    /** Daily Pulse: the bundle's triage program, when wire() connects one. */
    protected var pulseProgram: (suspend () -> kotlinx.serialization.json.JsonElement?)? = null

    /** PLT-02: while a screening runs and the app is visible, a foreground service keeps it alive. */
    private fun keepScreeningInForeground() {
        scope.launch {
            combine(patient.view, foreground.state) { v, fg -> v.screening.running && fg }
                .distinctUntilChanged()
                .collect { if (it) ScreeningService.start(this@InclusionApplication) }
        }
    }

    /**
     * Results Before the Call: the periodic portal check runs only while an open account workspace
     * has a portal connected; a demo, a disconnected portal or a sign-out stops it.
     */
    private fun keepResultsCheck() {
        scope.launch {
            patient.view
                .map { v -> if (v.ready) results.backgroundCheckWanted(v) else null }
                .filterNotNull()
                .distinctUntilChanged()
                .collect { ResultsCheck.sync(this@InclusionApplication, it) }
        }
        auth.observe { user -> if (user == null) ResultsCheck.sync(this, false) }
    }

    companion object {
        const val HEARTH_PUSH_PREF = "pref.hearthPush"
        val systemClock = object : Clock {
            override fun nowIso() = Instant.now().toString()
            override fun today() = LocalDate.now().toString()
        }
    }
}

/** Where no on-device model is wired (tests): Daily Pulse still reads temperatures by rule. */
object NoDeviceModel : DeviceModelPort {
    override suspend fun availability() = ModelAvailability.UNAVAILABLE
    override suspend fun download(onProgress: (Long) -> Unit) = ModelAvailability.UNAVAILABLE
    override suspend fun readText(prompt: Phi<String>): String = error("no on-device model")
    override suspend fun readImage(prompt: String, image: Phi<Any>): String = error("no on-device model")
}

/** Shared records data, read from the assets that come from packages/conformance/records. */
class AssetRecords(private val context: Context) : RecordsData {
    private fun asset(path: String) = context.assets.open(path).use { String(it.readBytes()) }
    override val drugs: DrugTable by lazy { DrugTable.parse(asset("drugs.json")) }
    override val zip: ZipIndex by lazy { ZipIndex(asset("zip-centroids.txt")) }
    override fun sample(id: String): SamplePatient? = runCatching { Samples.parse(asset(Samples.asset(id))) }.getOrNull()
}

/** Theme and language: preferences, not health data; they stay on the device (AGENTS.md §5.7). */
class Preferences(private val context: Context) {
    private val prefs = context.getSharedPreferences("inclusion_preferences", Context.MODE_PRIVATE)
    val theme = MutableStateFlow(runCatching { ThemeChoice.valueOf(prefs.getString("theme", null) ?: "SYSTEM") }.getOrDefault(ThemeChoice.SYSTEM))

    fun setTheme(t: ThemeChoice) {
        prefs.edit().putString("theme", t.name).apply()
        theme.value = t
    }

    /** The chosen app language, or null for the device language. Android 13+ per-app languages. */
    var language: String?
        get() = if (Build.VERSION.SDK_INT >= 33) context.getSystemService(LocaleManager::class.java).applicationLocales.takeIf { !it.isEmpty }?.get(0)?.language else null
        set(value) {
            if (Build.VERSION.SDK_INT >= 33) {
                context.getSystemService(LocaleManager::class.java).applicationLocales = if (value == null) LocaleList.getEmptyLocaleList() else LocaleList.forLanguageTags(value)
            }
        }

    val canChooseLanguage get() = Build.VERSION.SDK_INT >= 33
}
