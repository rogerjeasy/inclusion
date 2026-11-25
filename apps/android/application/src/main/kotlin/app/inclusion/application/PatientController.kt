// The patient workspace (mirror apps/web/src/application/patient/PatientProvider.tsx): opens the
// vault of whoever is signed in (and the caregiver profile in use), keeps the state, derives
// results and simulators, and runs every patient action. Every change is persisted at once;
// writes are serialized and bound to the vault they belong to, so one person's state can never
// land in another's vault.
package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.CalendarEntry
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.EngineConfig
import app.inclusion.domain.engine.FactImpact
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.IncrementalScreen
import app.inclusion.domain.engine.JudgeBatch
import app.inclusion.domain.engine.JudgeQuestion
import app.inclusion.domain.engine.LocationProfile
import app.inclusion.domain.engine.NearMiss
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.crossroads
import app.inclusion.domain.engine.eligibilityCalendar
import app.inclusion.domain.engine.nearMisses
import app.inclusion.domain.engine.oneFactAway
import app.inclusion.domain.engine.summarize
import app.inclusion.records.Candidate
import app.inclusion.records.DocumentKind
import app.inclusion.records.DrugTable
import app.inclusion.records.FactCounts
import app.inclusion.records.FactMethod
import app.inclusion.records.FactSource
import app.inclusion.records.FhirInputError
import app.inclusion.records.InterviewReading
import app.inclusion.records.MAX_ANSWER_CHARS
import app.inclusion.records.NoteDoc
import app.inclusion.records.OcrPage
import app.inclusion.records.SamplePatient
import app.inclusion.records.SnapFinding
import app.inclusion.records.Timeline
import app.inclusion.records.ZipIndex
import app.inclusion.records.confirmAll
import app.inclusion.records.confirmFact
import app.inclusion.records.countFacts
import app.inclusion.records.engineFacts
import app.inclusion.records.forge
import app.inclusion.records.groundOnPage
import app.inclusion.records.interviewPrompt
import app.inclusion.records.lensPrompt
import app.inclusion.records.mapFhir
import app.inclusion.records.newOnly
import app.inclusion.records.normalizeZip
import app.inclusion.records.parseFhirText
import app.inclusion.records.photoPrompt
import app.inclusion.records.readNote
import app.inclusion.records.removeFact
import app.inclusion.records.resolveConflict
import app.inclusion.records.resourcesOf
import app.inclusion.records.setFact
import app.inclusion.records.timelineCandidates
import app.inclusion.records.validateInterview
import app.inclusion.records.validateLens
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Shared, read-only data the workspace needs: drug table, ZIP centroids, sample patients. */
interface RecordsData {
    val drugs: DrugTable
    val zip: ZipIndex
    fun sample(id: String): SamplePatient?
}

class PatientServices(
    val openVault: (owner: String) -> VaultPort,
    val ledger: BindableLedger,
    val trials: TrialsPort,
    val judge: JudgePort,
    val device: DeviceModelPort,
    val relay: BriefRelayPort,
    val reports: ReportsPort,
    val config: ConfigPort,
    val data: RecordsData,
    val clock: Clock,
    /** The phone's medical records (Health Connect), when the platform has them. */
    val medical: MedicalRecordsPort? = null,
    /** A patient portal (SMART on FHIR), when one is wired up (REC-03). */
    val portal: PortalPort? = null,
    /** Whether the app is in the foreground: Gemini Nano only runs then (PLT-02). */
    val foreground: StateFlow<Boolean> = MutableStateFlow(true),
    val telemetry: TelemetryPort? = null,
    val pressure: PressurePort? = null,
    val push: PushPort? = null,
    val reminders: RemindersPort? = null,
    val ocr: TextRecognitionPort? = null,
    val preferences: PreferencesPort = MemoryPreferences(),
    /** Uniform in [0, 1), from a cryptographic source (randomized response, profile ids). */
    val random: () -> Double = { Math.random() },
    val backoff: Backoff = Backoff(),
    /** This build's version name, for the minimum-version check (OPS-05). */
    val appVersion: String = "0.0.0",
)

/** The ledger lives in the vault of whoever is signed in. */
interface BindableLedger : LedgerPort {
    suspend fun bind(vault: VaultPort?)
}

enum class ImportError { NOT_JSON, NOT_FHIR, EMPTY, DEMO_ONLY, NOTHING_FOUND }
enum class TravelError { ZIP_INVALID, ZIP_UNKNOWN }

/** Report Snap's distinct outcomes (REC-08), each with its own plain message. */
enum class SnapError { DEMO_ONLY, TURNED_OFF, MODEL_UNAVAILABLE, IMAGE_UNREADABLE, NO_TEXT, MODEL_FAILED, NOTHING_FOUND, NOT_GROUNDED }

data class SnapResult(val summary: ImportSummary, val findings: List<SnapFinding>, val page: OcrPage)

/** What the on-device model understood from the person's own words (REC-12). */
sealed interface InterviewOutcome {
    data class Understood(val reading: InterviewReading) : InterviewOutcome
    data object NotUnderstood : InterviewOutcome
    data object Unavailable : InterviewOutcome
    data object TurnedOff : InterviewOutcome
}

data class ImportSummary(val facts: Int, val notes: Int, val fromModel: Int)

data class ScreeningRun(
    val running: Boolean = false,
    val event: ScreeningEvent? = null,
    val stats: ScreeningStats? = null,
    /** Paused by the scheduler; it resumes on its own (PLT-02, MAT-13). */
    val paused: PauseReason? = null,
)

data class PatientInsights(
    val results: ScreeningResults,
    val impacts: List<FactImpact>,
    val calendar: List<CalendarEntry>,
    val nearMisses: List<NearMiss>,
)

data class AnswerSet(val share: SharedBrief, val reply: CareTeamReply)

data class TrialsStatus(val sync: TrialsSync? = null, val loading: Boolean = true)

/** On-device switches the person controls (not health data). */
data class Switches(val watch: Boolean = true, val telemetry: Boolean = false, val impact: Boolean = false)

data class PatientView(
    val ready: Boolean = false,
    val isDemo: Boolean = false,
    val state: PatientState = PatientState(),
    val counts: FactCounts = FactCounts(0, 0, 0, 0),
    val today: String = "",
    val trials: TrialsStatus = TrialsStatus(),
    val programs: List<CriteriaProgram> = emptyList(),
    val insights: PatientInsights? = null,
    val summary: DeidentifiedSummary? = null,
    val screening: ScreeningRun = ScreeningRun(),
    val modelAvailability: ModelAvailability? = null,
    val modelProgress: Long? = null,
    val ledger: List<LedgerEntry> = emptyList(),
    val answers: List<AnswerSet> = emptyList(),
    val doorChecks: List<DoorCheckSummary> = emptyList(),
    /** The treatment timeline from the last import (kept for this session). */
    val timeline: Timeline? = null,
    val config: AppConfig = AppConfig(),
    /** This build is older than min_app_version_android: the blocking update screen. */
    val updateRequired: Boolean = false,
    val profiles: ProfilesIndex = ProfilesIndex(),
    val switches: Switches = Switches(),
) {
    val programsById: Map<String, CriteriaProgram> by lazy { programs.associateBy { it.nctId } }
    val bundleVersion: Int? get() = (trials.sync as? TrialsSync.Ready)?.bundle?.version
    val activeProfile: Profile? get() = profiles.active?.let { id -> profiles.list.firstOrNull { it.id == id } }
}

const val BRIEF_TTL_DAYS = 7

/** How long a paused screening waits before it goes on by itself. */
private const val BUSY_RESUME_MS = 60_000L
private const val QUOTA_RESUME_MS = 15 * 60_000L

class PatientController(
    /** Public so feature controllers built on this one (Visit Loop) share the same ports. */
    val services: PatientServices,
    private val scope: CoroutineScope,
) {
    private val _view = MutableStateFlow(PatientView())
    val view: StateFlow<PatientView> = _view.asStateFlow()

    private var vault: VaultPort? = null
        set(value) {
            field = value
            onWorkspace?.invoke(value)
        }

    /** Hearth (PRV-14): routes judge calls down the privacy ladder (a family device before the cloud). */
    var judgeRouter: JudgeRouter? = null

    /** Hearth: told about each workspace (vault) that opens or closes, so its circle follows it. */
    var onWorkspace: ((VaultPort?) -> Unit)? = null
    /** The account's own vault: the ledger and the profile list live here. */
    private var mainVault: VaultPort? = null
    private var owner: String? = null
    private var user: SessionUser? = null
    /** Re-checks only the trials an edit can affect (MAT-11). */
    private val screener = IncrementalScreen()
    private var screeningJob: Job? = null
    private var resumeJob: Job? = null
    private val writes = Channel<Triple<VaultPort, Int, PatientState>>(Channel.CONFLATED)
    private val routing = RoutingBuffer()
    /** Set when a new trial list moved a saved or possible study (read by backgroundSync). */
    private var watchNotify = false

    /**
     * Bumped on every workspace change (another user, another profile) and wipe. Async work
     * captures it and drops its result when the workspace changed meanwhile, so one person's
     * data never lands in another's state or vault.
     */
    @Volatile private var generation = 0
    private var unsubscribeLedger: (() -> Unit)? = null

    init {
        scope.launch {
            for ((v, gen, s) in writes) if (v === vault && gen == generation) runCatching { v.set(PATIENT_KEY, PatientJson.encode(s)) }
        }
        unsubscribeLedger = services.ledger.subscribe { scope.launch { _view.update { it.copy(ledger = services.ledger.list()) } } }
        _view.update { it.copy(switches = readSwitches(false)) }
    }

    private val state get() = _view.value.state

    private val _portal = MutableStateFlow<PortalStatus>(PortalStatus.Idle)
    /** Patient-portal connect (REC-03): where the sign-in and the read are. */
    val portal: StateFlow<PortalStatus> = _portal.asStateFlow()
    /** The workspace the portal sign-in started in; records never land in another. */
    private var portalGeneration = -1
    private fun nowIso() = services.clock.nowIso()

    // ---------- session and caregiver profiles (REC-14) ----------

    /** Opens the vault of whoever is signed in (null: signed out). */
    fun bindSession(user: SessionUser?) {
        val uid = user?.uid
        if (uid == owner) return
        owner = uid
        this.user = user
        mainVault = null
        detach(clearProfiles = true)
        if (uid == null || user == null) { scope.launch { services.ledger.bind(null) }; return }
        val gen = generation
        val main = services.openVault(uid)
        scope.launch {
            val idx = parseProfiles(runCatching { main.get(PROFILES_KEY) }.getOrNull())
            services.ledger.bind(main)
            if (owner != uid || gen != generation) return@launch
            mainVault = main
            _view.update { it.copy(profiles = idx, ledger = services.ledger.list()) }
            openWorkspace(user, idx.active)
        }
    }

    /** Forgets the open workspace (its vault, state and session-only results). */
    private fun detach(clearProfiles: Boolean = false) {
        generation++
        resetPortal()
        screeningJob?.cancel()
        resumeJob?.cancel()
        vault = null
        screener.clear()
        val v = _view.value
        _view.value = PatientView(
            trials = v.trials, programs = v.programs, modelAvailability = v.modelAvailability, config = v.config,
            updateRequired = v.updateRequired, switches = readSwitches(false),
            profiles = if (clearProfiles) ProfilesIndex() else v.profiles, ledger = if (clearProfiles) emptyList() else v.ledger,
        )
    }

    private suspend fun openWorkspace(user: SessionUser, profileId: String?) {
        val main = mainVault ?: return
        val gen = generation
        val v = if (profileId == null) main else services.openVault(profileOwner(user.uid, profileId))
        var loaded = PatientJson.decode(runCatching { v.get(PATIENT_KEY) }.getOrNull())
        if (shouldAutoWipe(loaded, nowIso())) { v.wipe(); loaded = PatientState() }
        if (gen != generation || owner != user.uid) return
        vault = v
        val today = services.clock.today()
        // Reminders for dates that have passed are done.
        loaded = loaded.copy(reminders = loaded.reminders.filter { it.date > today })
        commit(user.anonymous) { loaded.copy(lastUsedAt = nowIso()) }
        _view.update { it.copy(ready = true, isDemo = user.anonymous, switches = readSwitches(user.anonymous)) }
        if (loaded.screeningPending) resumeWhenPossible(PauseReason.BACKGROUND, gen)
    }

    private suspend fun saveProfiles(next: ProfilesIndex) {
        mainVault?.set(PROFILES_KEY, profilesJson(next))
        _view.update { it.copy(profiles = next) }
    }

    /** Adds a person and opens their (empty) workspace. False when it can't be added. */
    suspend fun addProfile(label: String): Boolean {
        val u = user ?: return false
        if (u.anonymous) return false
        val next = addProfile(_view.value.profiles, label, newProfileId(services.random), nowIso()) ?: return false
        saveProfiles(next)
        detach()
        openWorkspace(u, next.active)
        return true
    }

    suspend fun switchProfile(id: String?) {
        val u = user ?: return
        val cur = _view.value.profiles
        if (cur.active == id) return
        val next = switchProfile(cur, id)
        if (next == cur) return
        saveProfiles(next)
        detach()
        openWorkspace(u, next.active)
    }

    suspend fun renameProfile(id: String, label: String) = saveProfiles(renameProfile(_view.value.profiles, id, label))

    /** Erases that person's vault (key first, then data), then forgets them. */
    suspend fun removeProfile(id: String) {
        val u = user ?: return
        if (_view.value.profiles.active == id) switchProfile(null)
        services.openVault(profileOwner(u.uid, id)).wipe()
        saveProfiles(removeProfile(_view.value.profiles, id))
    }

    // ---------- start-up ----------

    /**
     * Loads the trial list, Remote Config and the model's readiness (call at start-up). When Gemini
     * Nano can be downloaded, the download starts at once in the background, so the model is ready
     * by the first screening; nothing waits for it, and its progress shows with the availability.
     */
    fun start() {
        scope.launch { refreshConfig() }
        scope.launch {
            refreshModel()
            if (_view.value.modelAvailability == ModelAvailability.DOWNLOADABLE) downloadModel()
        }
        scope.launch { syncTrials() }
        scope.launch { if (watchOn()) runCatching { services.push?.subscribe() } }
    }

    suspend fun refreshConfig() {
        services.config.refresh()
        val cfg = services.config.current()
        _view.update {
            it.copy(config = cfg, updateRequired = isBelowMinVersion(services.appVersion, cfg.minAppVersionAndroid), switches = readSwitches(it.isDemo))
        }
    }

    /** Fetches a newer trial list if there is one; returns whether it changed. */
    private suspend fun syncTrials(): Boolean {
        val sync = services.trials.sync()
        val programs = if (sync is TrialsSync.Ready) runCatching { services.trials.programs() }.getOrDefault(emptyList()) else emptyList()
        val updated = sync is TrialsSync.Ready && sync.updated
        _view.update { it.copy(trials = TrialsStatus(sync, false), programs = programs.ifEmpty { if (sync is TrialsSync.Ready) it.programs else emptyList() }) }
        recompute()
        return updated
    }

    /**
     * Amendment Watch (TRI-06, C2): a topic ping says a new trial list exists. Syncs it in the
     * background, re-screens on the device (rules and cached answers only: the model only runs in
     * the foreground), and returns whether a saved or possible study changed group, so the app
     * posts its one quiet notification.
     */
    suspend fun backgroundSync(): Boolean {
        if (!watchOn()) return false
        // Started by a background ping: wait for the vault to open (a signed-out device has none).
        withTimeoutOrNull(20_000) { _view.first { it.ready || owner == null } } ?: return false
        if (!_view.value.ready || _view.value.isDemo) return false
        watchNotify = false
        syncTrials()
        return watchNotify.also { watchNotify = false }
    }

    /**
     * Started in the background (a WorkManager job): waits for the vault to open. False on a
     * signed-out device, or when it does not open in time.
     */
    suspend fun awaitWorkspace(timeoutMs: Long = 20_000): Boolean {
        withTimeoutOrNull(timeoutMs) { _view.first { it.ready || owner == null } } ?: return false
        return _view.value.ready
    }

    // ---------- state ----------

    private fun commit(isDemo: Boolean = _view.value.isDemo, f: (PatientState) -> PatientState) {
        _view.update { it.copy(state = f(it.state), isDemo = isDemo) }
        recompute()
        persist()
    }

    private fun persist() {
        vault?.let { writes.trySend(Triple(it, generation, state)) }
    }

    private fun update(f: (PatientState) -> PatientState) = commit(f = f)

    // ---------- Results Before the Call: hooks for ResultsController ----------

    /** A token for the open workspace (user, profile, demo). Async results work captures it first. */
    fun workspaceToken(): Int = generation

    /**
     * Applies [f] to the LATEST state only if the workspace is still the one [token] was taken in;
     * a delivery read while the person switched profile, signed out or wiped is never written.
     */
    fun updateIf(token: Int, f: (PatientState) -> PatientState): Boolean {
        if (token != generation || vault == null) return false
        update(f)
        return true
    }

    /** The engine input as it is now (confirmed facts, trials, travel, verdicts). */
    fun currentScreenInput(): ScreenInput = screenInput()

    private fun profile(s: PatientState) = s.travel?.let { LocationProfile(it.lat, it.lon, it.radiusKm.toDouble()) }

    private fun screenInput(): ScreenInput {
        val v = _view.value
        return ScreenInput(engineFacts(v.state.facts), v.programs, profile(v.state), v.state.verdicts, services.clock.today(), EngineConfig(v.config.shortlistSize))
    }

    private fun recompute() {
        val v = _view.value
        val facts = engineFacts(v.state.facts)
        val today = services.clock.today()
        val insights = if (v.programs.isEmpty() || facts.isEmpty()) null else runCatching {
            val input = screenInput()
            val results = screener.screen(input)
            PatientInsights(results, oneFactAway(input, results), eligibilityCalendar(input, results), nearMisses(input, results))
        }.getOrNull()
        _view.update { it.copy(insights = insights, counts = countFacts(it.state.facts), summary = summarize(facts, today), today = today) }
        watch(insights)
    }

    /** Amendment Watch: compare groups after a new trial list. */
    private fun watch(insights: PatientInsights?) {
        val version = _view.value.bundleVersion ?: return
        if (insights == null || !_view.value.ready) return
        val s = state
        val groups = insights.results.trials.associate { it.nctId to it.group }
        if (s.lastBundleVersion == version && s.lastGroups != null) return
        val newList = s.lastBundleVersion != null && s.lastBundleVersion != version
        val changes = if (newList) watchChanges(s.lastGroups, groups, version, nowIso()) else emptyList()
        if (newList && watchNotifies(s.lastGroups, groups, s.saved)) watchNotify = true
        _view.update {
            it.copy(state = it.state.copy(
                previousGroups = if (newList) s.lastGroups else it.state.previousGroups,
                lastGroups = groups, lastBundleVersion = version, changes = (changes + it.state.changes).take(50),
            ))
        }
        persist()
    }

    // ---------- records ----------

    private fun addCandidates(cands: List<Candidate>, kind: SourceKind, label: String) {
        val at = nowIso()
        update { s -> s.copy(facts = forge(s.facts, cands, at), sources = s.sources + SourceRecord(kind, label, at, cands.map { it.id }.toSet().size)) }
    }

    private fun recordDevice(feature: TelemetryFeature, ok: Boolean, latencyMs: Long, fallback: TelemetryFallback = TelemetryFallback.NONE) {
        routing.add(RoutingEvent(feature, if (ok) TelemetryRoute.ON_DEVICE else TelemetryRoute.RULES_ONLY, _view.value.modelAvailability.telemetry(), latencyMs, fallback))
    }

    private inline fun <T> timed(block: () -> T): Pair<T, Long> {
        val t0 = System.nanoTime()
        val r = block()
        return r to (System.nanoTime() - t0) / 1_000_000
    }

    /** Runs the on-device Pathology Lens over notes the rules have read; adds only what they missed. */
    private suspend fun lensPass(notes: List<NoteDoc>): List<Candidate> {
        if (notes.isEmpty()) return emptyList()
        // The model step can be switched off remotely; the rules still ran (C4).
        if (!_view.value.config.on(Feature.LENS_MODEL)) { recordDevice(TelemetryFeature.LENS, false, 0, TelemetryFallback.DISABLED); return emptyList() }
        if (services.device.availability() != ModelAvailability.AVAILABLE) { recordDevice(TelemetryFeature.LENS, false, 0, TelemetryFallback.UNAVAILABLE); return emptyList() }
        return notes.take(12).flatMap { n ->
            val (found, ms) = timed {
                runCatching {
                    val reply = services.device.readText(phi(lensPrompt(n.text)))
                    newOnly(readNote(n), validateLens(reply, n.document, n.title, n.date, n.ref, n.text).candidates)
                }
            }
            recordDevice(TelemetryFeature.LENS, found.isSuccess, ms, if (found.isSuccess) TelemetryFallback.NONE else TelemetryFallback.ERROR)
            found.getOrDefault(emptyList())
        }
    }

    /** A synthetic sample patient's FHIR bundle (debug Health Connect loader). */
    fun sampleBundle(id: String): kotlinx.serialization.json.JsonObject? = services.data.sample(id)?.bundle

    suspend fun loadSample(id: String): ImportSummary {
        val s = services.data.sample(id) ?: return ImportSummary(0, 0, 0)
        val at = nowIso()
        val imp = mapFhir(resourcesOf(s.bundle), services.clock.today(), services.data.drugs)
        val point = services.data.zip.lookup(s.zip)
        screeningJob?.cancel()
        resumeJob?.cancel()
        val demo = _view.value.isDemo
        // A sample replaces whatever is on the device: synthetic data never mixes with anything else.
        update { prev ->
            // A demo is a synthetic patient, so it starts with the cloud backup on to show hybrid
            // inference: device first, then the de-identified cloud, each call in the ledger. The
            // person can switch to Device only on the Privacy screen; a later sample keeps that choice.
            val firstDemoSample = demo && prev.sampleId == null
            PatientState(
                privacy = if (firstDemoSample) PrivacyMode.CLOUD_BACKUP else prev.privacy,
                cloudConsentAt = if (firstDemoSample) at else prev.cloudConsentAt,
                autoWipeDays = prev.autoWipeDays,
                facts = forge(emptyMap(), imp.candidates + s.intake, at),
                sources = listOf(SourceRecord(SourceKind.SAMPLE, s.name, at, imp.candidates.map { it.id }.toSet().size)),
                travel = point?.let { TravelProfile(s.zip, s.radiusKm, it.lat, it.lon) },
                lastUsedAt = at,
                sampleId = s.id,
            )
        }
        services.reminders?.cancelAll()
        _view.update { it.copy(screening = ScreeningRun(), doorChecks = emptyList(), timeline = imp.timeline) }
        return ImportSummary(imp.candidates.map { it.id }.toSet().size, imp.notes.size, 0)
    }

    suspend fun importFhir(text: String, label: String, kind: SourceKind = SourceKind.FILE): Either<ImportSummary, ImportError> {
        if (_view.value.isDemo) return Either.Err(ImportError.DEMO_ONLY)
        return importText(text, label, kind)
    }

    /**
     * Reads the phone's medical records (REC-02). A demo reads only Inclusion's synthetic source,
     * so no real record ever enters a demo (AGENTS.md §2.4).
     */
    suspend fun importMedicalRecords(label: String): Either<ImportSummary, ImportError> {
        val port = services.medical ?: return Either.Err(ImportError.NOTHING_FOUND)
        val text = try {
            port.read(syntheticOnly = _view.value.isDemo)
        } catch (_: Exception) {
            return Either.Err(ImportError.NOTHING_FOUND)
        }
        if (text == "[]") return Either.Err(ImportError.NOTHING_FOUND)
        return importText(text, label, SourceKind.PORTAL)
    }

    // ---------- patient portal (REC-03) ----------

    /**
     * Starts the portal sign-in. Returns the URL to open in the browser, or null (the status says
     * why). A demo may use only a test portal with synthetic patients (AGENTS.md §2.4).
     */
    suspend fun connectPortal(): String? {
        val port = services.portal ?: return failPortal(PortalError.FAILED)
        if (_portal.value == PortalStatus.Reading) return null
        if (_view.value.isDemo && !port.synthetic) return failPortal(PortalError.DEMO_ONLY)
        val gen = generation
        portalGeneration = gen
        _portal.value = PortalStatus.Opening
        return try {
            val url = port.begin()
            if (gen != generation) { port.cancel(); return null }
            _portal.value = PortalStatus.InBrowser
            url
        } catch (e: PortalException) {
            if (gen == generation) failPortal(e.error) else null
        } catch (_: Exception) {
            if (gen == generation) failPortal(PortalError.FAILED) else null
        }
    }

    /** The browser couldn't be opened for the sign-in. */
    fun portalNotOpened() {
        services.portal?.cancel()
        failPortal(PortalError.NO_BROWSER)
    }

    /**
     * The person came back from the browser. [redirect] is the portal's redirect, or null when they
     * closed the sign-in without finishing. A redirect nobody asked for, or one without this
     * sign-in's state, is ignored; one that comes after the sign-in was forgotten (the app was
     * closed meanwhile) asks to try again.
     */
    fun portalReturned(redirect: String?) {
        val port = services.portal ?: return
        when (_portal.value) {
            PortalStatus.InBrowser -> Unit
            PortalStatus.Idle -> { if (redirect != null) failPortal(PortalError.EXPIRED); return }
            else -> return
        }
        if (redirect == null) { port.cancel(); failPortal(PortalError.CANCELLED); return }
        // Another app can open the redirect address: one without this sign-in's state is ignored.
        if (!port.isOwnRedirect(redirect)) return
        val gen = generation
        if (gen != portalGeneration) { port.cancel(); failPortal(PortalError.EXPIRED); return }
        _portal.value = PortalStatus.Reading
        scope.launch {
            val next = try {
                val text = port.complete(redirect)
                // The workspace changed (another person, a wipe) while reading: drop it all.
                if (gen != generation) return@launch
                if (_view.value.isDemo && !port.synthetic) {
                    PortalStatus.Failed(PortalError.DEMO_ONLY)
                } else when (val r = importText(text, port.name, SourceKind.PORTAL)) {
                    is Either.Ok -> PortalStatus.Done(r.value)
                    is Either.Err -> PortalStatus.Failed(portalErrorOf(r.error))
                }
            } catch (e: PortalException) {
                PortalStatus.Failed(e.error)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Exception) {
                PortalStatus.Failed(PortalError.FAILED)
            }
            if (gen == generation) _portal.value = next
        }
    }

    /** Clears the last portal outcome (the person read it). */
    fun dismissPortal() {
        if (!_portal.value.busy) _portal.value = PortalStatus.Idle
    }

    private fun failPortal(e: PortalError): String? {
        _portal.value = PortalStatus.Failed(e)
        return null
    }

    private fun resetPortal() {
        if (_portal.value != PortalStatus.Idle) services.portal?.cancel()
        _portal.value = PortalStatus.Idle
    }

    private suspend fun importText(text: String, label: String, kind: SourceKind): Either<ImportSummary, ImportError> {
        val gen = generation
        return try {
            val imp = mapFhir(parseFhirText(text), services.clock.today(), services.data.drugs)
            val extra = lensPass(imp.notes)
            if (gen != generation) return Either.Err(ImportError.NOTHING_FOUND)
            val all = imp.candidates + extra
            if (all.isEmpty()) return Either.Err(ImportError.NOTHING_FOUND)
            addCandidates(all, kind, label)
            _view.update { it.copy(timeline = imp.timeline) }
            Either.Ok(ImportSummary(all.map { it.id }.toSet().size, imp.notes.size, extra.size))
        } catch (e: FhirInputError) {
            Either.Err(ImportError.valueOf(e.code))
        }
    }

    suspend fun readReport(text: String, title: String): Either<ImportSummary, ImportError> {
        if (_view.value.isDemo) return Either.Err(ImportError.DEMO_ONLY)
        val doc = NoteDoc(text, DocumentKind.PATHOLOGY_REPORT, title, services.clock.today())
        val gen = generation
        val rules = readNote(doc)
        val extra = lensPass(listOf(doc))
        if (gen != generation) return Either.Err(ImportError.NOTHING_FOUND)
        val all = rules + extra
        if (all.isEmpty()) return Either.Err(ImportError.NOTHING_FOUND)
        addCandidates(all, SourceKind.NOTE, title)
        return Either.Ok(ImportSummary(all.map { it.id }.toSet().size, 1, extra.size))
    }

    /**
     * Report Snap (REC-08): [image] is an android.graphics.Bitmap, read on the device only. The
     * page's text is recognized on the device; every fact the model proposes must quote words
     * that are really on the page, and those words are what the screen highlights.
     */
    suspend fun readPhoto(image: Any, title: String): Either<SnapResult, SnapError> {
        val v = _view.value
        if (v.isDemo) return Either.Err(SnapError.DEMO_ONLY)
        if (!v.config.on(Feature.REPORT_SNAP)) return Either.Err(SnapError.TURNED_OFF)
        if (services.device.availability() != ModelAvailability.AVAILABLE) {
            recordDevice(TelemetryFeature.SNAP, false, 0, TelemetryFallback.UNAVAILABLE)
            return Either.Err(SnapError.MODEL_UNAVAILABLE)
        }
        val gen = generation
        val photo = phi(image)
        val page = runCatching { services.ocr?.read(photo) }.getOrNull() ?: return Either.Err(SnapError.IMAGE_UNREADABLE)
        if (page.lines.none { it.text.isNotBlank() }) return Either.Err(SnapError.NO_TEXT)
        val (reply, ms) = timed { runCatching { services.device.readImage(photoPrompt(), photo) } }
        recordDevice(TelemetryFeature.SNAP, reply.isSuccess, ms, if (reply.isSuccess) TelemetryFallback.NONE else TelemetryFallback.ERROR)
        val text = reply.getOrElse { return Either.Err(SnapError.MODEL_FAILED) }
        if (gen != generation) return Either.Err(SnapError.MODEL_FAILED)
        val proposed = validateLens(text, DocumentKind.REPORT_PHOTO, title).candidates
        if (proposed.isEmpty()) return Either.Err(SnapError.NOTHING_FOUND)
        val findings = groundOnPage(proposed, page)
        if (findings.isEmpty()) return Either.Err(SnapError.NOT_GROUNDED)
        val found = findings.map { it.candidate }
        addCandidates(found, SourceKind.PHOTO, title)
        return Either.Ok(SnapResult(ImportSummary(found.map { it.id }.toSet().size, 1, found.size), findings, page))
    }

    // ---------- Guided Fact Interview (REC-12) ----------

    /** Saves an interview answer as a confirmed fact, from the person's own answers. */
    fun answerInterview(id: String, input: FactInput, quote: String? = null) = update {
        it.copy(facts = setFact(it.facts, id, input, FactMethod.PATIENT, nowIso(), FactSource(DocumentKind.INTAKE, date = services.clock.today(), quote = quote?.trim()?.takeIf { q -> q.isNotEmpty() }?.take(300))))
    }

    /** Reads the person's own words with the device-only model; one question per call. */
    suspend fun readInterviewAnswer(id: String, raw: String): InterviewOutcome {
        val text = raw.replace(Regex("\\s+"), " ").trim().take(MAX_ANSWER_CHARS)
        if (text.isEmpty()) return InterviewOutcome.NotUnderstood
        if (!_view.value.config.on(Feature.INTERVIEW_MODEL)) { recordDevice(TelemetryFeature.INTERVIEW, false, 0, TelemetryFallback.DISABLED); return InterviewOutcome.TurnedOff }
        if (services.device.availability() != ModelAvailability.AVAILABLE) { recordDevice(TelemetryFeature.INTERVIEW, false, 0, TelemetryFallback.UNAVAILABLE); return InterviewOutcome.Unavailable }
        val (reply, ms) = timed { runCatching { services.device.readText(phi(interviewPrompt(id, text))) } }
        val reading = reply.getOrNull()?.let { validateInterview(id, it, text) }
        recordDevice(TelemetryFeature.INTERVIEW, reply.isSuccess, ms, when { reply.isFailure -> TelemetryFallback.ERROR; reading == null -> TelemetryFallback.MALFORMED; else -> TelemetryFallback.NONE })
        return reading?.let { InterviewOutcome.Understood(it) } ?: InterviewOutcome.NotUnderstood
    }

    // ---------- Trial Q&A (TRI-10) ----------

    suspend fun askTrial(nctId: String, raw: String): QaResult {
        val program = _view.value.programsById[nctId]
        val question = cleanQuestion(raw)
        if (program == null || question == null) return QaResult.Empty
        if (!_view.value.config.on(Feature.TRIAL_QA)) return QaResult.Unavailable
        if (services.device.availability() != ModelAvailability.AVAILABLE) { recordDevice(TelemetryFeature.QA, false, 0, TelemetryFallback.UNAVAILABLE); return QaResult.Unavailable }
        val sources = qaSources(program)
        // readText is the device-only port: the question can never reach the cloud.
        val (reply, ms) = timed { runCatching { services.device.readText(phi(qaPrompt(sources, question))) } }
        val result = reply.getOrNull()?.let { validateQa(it, sources) } ?: QaResult.NotFound
        recordDevice(TelemetryFeature.QA, reply.isSuccess, ms, if (reply.isFailure) TelemetryFallback.ERROR else TelemetryFallback.NONE)
        return result
    }

    // ---------- facts ----------

    /** Daily Pulse (PulseController): changes its part of the encrypted workspace. */
    fun updatePulse(f: (kotlinx.serialization.json.JsonObject?) -> kotlinx.serialization.json.JsonObject) = update { it.copy(pulse = f(it.pulse)) }

    fun confirm(id: String) = update { it.copy(facts = confirmFact(it.facts, id, nowIso())) }
    fun confirmAllFacts() = update { it.copy(facts = confirmAll(it.facts, nowIso())) }
    fun setFactValue(id: String, input: FactInput) = update { it.copy(facts = setFact(it.facts, id, input, FactMethod.PATIENT, nowIso())) }
    fun remove(id: String) = update { it.copy(facts = removeFact(it.facts, id)) }
    fun resolve(id: String, choice: Candidate) = update { it.copy(facts = resolveConflict(it.facts, id, choice, nowIso())) }

    fun applyTimeline(t: Timeline) {
        val at = nowIso()
        val cands = timelineCandidates(t, services.clock.today())
        // The patient confirmed the timeline: its facts are theirs.
        update { s ->
            var f = forge(s.facts, cands, at)
            for (c in cands) f = confirmFact(f, c.id, at)
            s.copy(facts = f)
        }
        _view.update { it.copy(timeline = t) }
    }

    fun setTravel(raw: String, radiusKm: Int): TravelError? {
        val zip5 = normalizeZip(raw) ?: return TravelError.ZIP_INVALID
        val point = services.data.zip.lookup(zip5) ?: return TravelError.ZIP_UNKNOWN
        update { it.copy(travel = TravelProfile(zip5, radiusKm, point.lat, point.lon)) }
        return null
    }

    fun clearTravel() = update { it.copy(travel = null) }

    fun setPrivacy(mode: PrivacyMode) {
        if (mode == PrivacyMode.DEVICE_ONLY) {
            // Takes effect immediately, even mid-screening (PRV-01); it goes on, device only.
            val wasRunning = _view.value.screening.running
            screeningJob?.cancel()
            update { it.copy(privacy = PrivacyMode.DEVICE_ONLY) }
            if (wasRunning) resumeWhenPossible(PauseReason.BACKGROUND, generation)
        } else {
            update { it.copy(privacy = PrivacyMode.CLOUD_BACKUP, cloudConsentAt = nowIso()) }
        }
    }

    // ---------- screening (PLT-02, MAT-13) ----------

    fun runScreening() {
        val v = _view.value
        if (v.screening.running || v.programs.isEmpty()) return
        screeningJob?.cancel()
        resumeJob?.cancel()
        _view.update { it.copy(screening = ScreeningRun(running = true)) }
        update { it.copy(screeningPending = true) }
        val bundleVersion = v.bundleVersion
        val gen = generation
        val demo = v.isDemo
        screeningJob = scope.launch {
            try {
                val input = screenInput()
                // Demo: answers prepared in advance for the synthetic patient replace model calls;
                // anything left goes to the live judge, with the dial deciding device only or device
                // then cloud.
                var verdicts = state.verdicts
                var prepared = 0
                var preparedBy: String? = null
                val preparedKeys = ArrayList<String>()
                if (demo && bundleVersion != null) {
                    val pack = parseDemoPack(runCatching { services.trials.demoPack(bundleVersion) }.getOrNull())
                    packVerdicts(pack, state.sampleId, input.facts, bundleVersion, nowIso(), input.now)?.let {
                        prepared = it.size
                        preparedKeys += it.keys.filter { q -> q !in verdicts }
                        verdicts = it + verdicts
                        preparedBy = pack?.model
                    }
                }
                fun mode() = state.privacy
                val cfg = _view.value.config
                val out = runScreening(
                    facts = input.facts,
                    programs = input.trials,
                    profile = input.profile,
                    verdicts = verdicts,
                    now = input.now,
                    mode = mode(),
                    // The dial is re-read on every call, so switching it off stops the cloud at once.
                    judge = object : JudgePort {
                        override suspend fun judge(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode) =
                            judgeRouter?.judge(summary, batch, mode(), services.judge)?.let { (r, rung) -> r.copy(rung = rung) }
                                ?: services.judge.judge(summary, batch, mode())
                        // A hybrid retry is the cloud rung itself, so it skips the family-device ladder.
                        override suspend fun judgeInCloud(summary: DeidentifiedSummary, batch: JudgeBatch, mode: PrivacyMode) =
                            services.judge.judgeInCloud(summary, batch, mode())
                        // On-device audit of this device's answers. A family device audits its own and
                        // sends the readings back with them; the cloud's are never audited.
                        override suspend fun audit(summary: DeidentifiedSummary, question: JudgeQuestion) =
                            services.judge.audit(summary, question)
                        override suspend fun warmUp() = services.judge.warmUp()
                    },
                    config = input.config,
                    batchSize = cfg.judgeBatchSize,
                    backoff = services.backoff,
                    random = services.random,
                    // Gemini Nano only runs while Inclusion is in the foreground: pause before a call
                    // that would be refused, and go on when the person comes back.
                    shouldPause = {
                        if (!services.foreground.value && _view.value.modelAvailability == ModelAvailability.AVAILABLE) PauseReason.BACKGROUND else null
                    },
                    screener = screener::screen,
                    onEvent = { e -> _view.update { it.copy(screening = it.screening.copy(event = e)) } },
                    onCheckpoint = { verdicts -> if (gen == generation) update { it.copy(verdicts = verdicts) } },
                    onCall = { r, ms -> routing.add(routingOf(r, ms)) },
                )
                if (gen != generation) return@launch
                val paused = out.paused
                if (paused != null) {
                    update { it.copy(verdicts = out.verdicts, verdictBy = it.verdictBy + preparedKeys.associateWith { VerdictSource.PREPARED } + out.sources) }
                    _view.update { it.copy(screening = ScreeningRun(false, it.screening.event, null, paused)) }
                    flushTelemetry()
                    resumeWhenPossible(paused, gen)
                    return@launch
                }
                update {
                    it.copy(
                        verdicts = out.verdicts,
                        verdictBy = it.verdictBy + preparedKeys.associateWith { VerdictSource.PREPARED } + out.sources,
                        preparedBy = preparedBy ?: it.preparedBy,
                        screeningPending = false,
                        lastScreening = ScreeningRecord(nowIso(), out.stats.trials, out.stats.judgedOnDevice, out.stats.judgedInCloud, out.stats.unknown, bundleVersion),
                    )
                }
                val stats = if (demo) out.stats.copy(prepared = prepared) else out.stats
                _view.update { it.copy(screening = ScreeningRun(false, ScreeningEvent.Done(stats), stats)) }
                afterScreening(out.results)
            } finally {
                _view.update { if (it.screening.running) it.copy(screening = it.screening.copy(running = false)) else it }
            }
        }
    }

    private fun routingOf(r: JudgeResult, ms: Long) = RoutingEvent(
        feature = TelemetryFeature.JUDGE,
        route = when (r.source) {
            InferenceSource.ON_DEVICE -> TelemetryRoute.ON_DEVICE
            InferenceSource.IN_CLOUD -> TelemetryRoute.IN_CLOUD
            null -> TelemetryRoute.RULES_ONLY
        },
        availability = _view.value.modelAvailability.telemetry(),
        latencyMs = ms,
        fallback = r.fault.telemetry(),
    )

    /** Goes on with a paused screening when it can: back in the foreground, after a short wait. */
    private fun resumeWhenPossible(reason: PauseReason, gen: Int) {
        resumeJob?.cancel()
        resumeJob = scope.launch {
            when (reason) {
                PauseReason.BACKGROUND -> Unit
                PauseReason.BUSY -> delay(BUSY_RESUME_MS)
                PauseReason.QUOTA, PauseReason.BATTERY -> delay(QUOTA_RESUME_MS)
            }
            services.foreground.first { it }
            _view.first { it.programs.isNotEmpty() && it.ready }
            if (gen != generation || !state.screeningPending || _view.value.screening.running) return@launch
            runScreening()
        }
    }

    /** The person asked to go on now. */
    fun resumeScreening() {
        resumeJob?.cancel()
        runScreening()
    }

    /** The person stopped the screening: it doesn't resume by itself. */
    fun cancelScreening() {
        resumeJob?.cancel()
        screeningJob?.cancel()
        update { it.copy(screeningPending = false) }
        _view.update { it.copy(screening = it.screening.copy(running = false, paused = null)) }
    }

    /** Counters (opt-in, content-free) and the Pressure Map word (opt-in), once per screening. */
    private fun afterScreening(results: ScreeningResults) {
        flushTelemetry()
        val v = _view.value
        if (impactOn()) scope.launch { runCatching { services.telemetry?.impact(ImpactEvent.SCREENING_RUN) } }
        val s = state
        val port = services.pressure ?: return
        if (!v.config.on(Feature.PRESSURE_MAP) || !pressureDue(s.pressureOptIn, s.pressureSentAt, v.isDemo, nowIso())) return
        val report = pressureReport(results, services.random, s.pressureMemo) ?: return
        val gen = generation
        // Keep the permanent answer whether or not the send succeeds.
        update { it.copy(pressureMemo = report.memo) }
        scope.launch {
            val r = runCatching { port.send(report.send) }.getOrDefault(PressureSend.FAILED)
            if (r != PressureSend.FAILED && gen == generation) update { it.copy(pressureSentAt = nowIso()) }
        }
    }

    private fun flushTelemetry() {
        val events = routing.drain()
        if (!telemetryOn() || events.isEmpty()) return
        val port = services.telemetry ?: return
        scope.launch { runCatching { port.routing(events.take(20)) } }
    }

    // ---------- opt-ins (PRV-13, ECO-02, ECO-04, TRI-06) ----------

    private fun watchOn() = services.preferences.bool(PrefKeys.WATCH) ?: true
    private fun telemetryOn() = services.preferences.bool(PrefKeys.TELEMETRY) ?: _view.value.config.telemetryEnabledDefault
    private fun impactOn() = !_view.value.isDemo && _view.value.config.on(Feature.IMPACT_COUNTERS) && services.preferences.bool(PrefKeys.IMPACT) == true

    private fun readSwitches(isDemo: Boolean) = Switches(
        watch = watchOn(),
        telemetry = services.preferences.bool(PrefKeys.TELEMETRY) ?: _view.value.config.telemetryEnabledDefault,
        impact = !isDemo && services.preferences.bool(PrefKeys.IMPACT) == true,
    )

    private fun refreshSwitches() = _view.update { it.copy(switches = readSwitches(it.isDemo)) }

    /** Amendment Watch on or off (default on). Off also forgets the device's push registration. */
    suspend fun setWatch(on: Boolean) {
        services.preferences.setBool(PrefKeys.WATCH, on)
        refreshSwitches()
        runCatching { if (on) services.push?.subscribe() else services.push?.unsubscribe() }
    }

    fun setTelemetry(on: Boolean) { services.preferences.setBool(PrefKeys.TELEMETRY, on); refreshSwitches() }

    fun setImpact(on: Boolean) {
        if (_view.value.isDemo) return
        services.preferences.setBool(PrefKeys.IMPACT, on)
        refreshSwitches()
    }

    fun setPressureOptIn(on: Boolean) {
        if (_view.value.isDemo) return
        update { it.copy(pressureOptIn = on, pressureSentAt = if (on) it.pressureSentAt else null) }
    }

    /** The public Pressure Map, debiased; null when it can't be loaded. */
    suspend fun pressureMap(): PressureMap? = services.pressure?.totals()?.let(::estimatePressure)

    /** A "contact this study" tap (ECO-04 counts it, opt-in only; nothing about the study). */
    fun contactTap() { if (impactOn()) scope.launch { runCatching { services.telemetry?.impact(ImpactEvent.CONTACT_TAP) } } }

    fun briefShared() { if (impactOn()) scope.launch { runCatching { services.telemetry?.impact(ImpactEvent.BRIEF_SHARED) } } }

    // ---------- reminders (MAT-07) ----------

    /** Sets or cancels the local reminder for a date in Coming up. It fires the day before, at 9:00. */
    fun toggleReminder(nctId: String, date: String) {
        val r = Reminder(nctId, date)
        val port = services.reminders
        if (r in state.reminders) {
            port?.cancel(reminderKey(r))
            update { it.copy(reminders = it.reminders - r) }
            return
        }
        val day = runCatching { LocalDate.parse(date) }.getOrNull() ?: return
        if (date <= services.clock.today()) return
        val now = Instant.parse(nowIso()).toEpochMilli()
        val fireAt = day.minusDays(1).atTime(9, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        port?.schedule(reminderKey(r), maxOf(fireAt, now + 60_000))
        update { it.copy(reminders = (it.reminders + r).distinct().take(50)) }
    }

    // ---------- Door Check ----------

    fun doorCheck(q: DoorCheckQuery, newLine: Boolean = true): DoorCheckSummary? {
        val insights = _view.value.insights ?: return null
        val open = insights.results.trials.count { it.group != Group.NOT_A_MATCH }
        return runCatching { runDoorCheck(screenInput(), _view.value.programs, q, services.data.drugs, open, newLine) }.getOrNull()
    }

    // ---------- Visit Loop ----------

    /** Visit Loop's part of the vault state (visits, summaries, alerts). */
    fun updateVisitLoop(f: (VisitLoopState) -> VisitLoopState) = update { it.copy(visitLoop = f(it.visitLoop)) }

    /** Values the patient confirmed one by one (After-Visit Summary): theirs now, with their quotes. */
    fun saveConfirmedFacts(cands: List<Candidate>, kind: SourceKind, label: String) {
        if (cands.isEmpty()) return
        val at = nowIso()
        update { s ->
            var f = s.facts
            for (c in cands) f = setFact(f, c.id, FactInput(c.value, c.observedAt, c.complete == true, c.qualifier), FactMethod.PATIENT, at, c.source)
            s.copy(facts = f, sources = s.sources + SourceRecord(kind, label, at, cands.map { it.id }.toSet().size))
        }
    }

    fun rememberDoorCheck(s: DoorCheckSummary) =
        _view.update { v -> v.copy(doorChecks = (listOf(s) + v.doorChecks.filter { it.therapyClass != s.therapyClass }).take(3)) }

    // ---------- Crossroads ----------

    /** Starting paths from today's possible matches and calendar doors (never a suggestion). */
    fun crossroadsDefaults(): List<PathSpec> {
        val v = _view.value
        val insights = v.insights ?: return emptyList()
        val therapy = if (v.isDemo) v.state.sampleId?.let { DEMO_THERAPY[it] } else null
        val comparator = if (v.isDemo) v.state.sampleId?.let { DEMO_COMPARATOR[it] } else null
        return defaultPaths(insights.results, insights.calendar, therapy, comparator)
    }

    /** The comparison for these paths, computed on the device; null until they can be compared. */
    fun crossroadsCompare(paths: List<PathSpec>, stopAfterMonths: Int): ComparisonTable? {
        val v = _view.value
        if (v.insights == null || !canCompare(paths)) return null
        return runCatching {
            buildTable(crossroads(screenInput(), toEnginePaths(paths), stopAfterMonths.toDouble()), paths, v.programsById)
        }.getOrNull()
    }

    /** The drug the patient typed, as (name, class) from the bundled RxNorm-based table (as Door Check). */
    fun crossroadsDrug(text: String): Pair<String, String>? = resolveTherapyClass(DoorCheckQuery.Drug(text), services.data.drugs)

    fun saveCrossroads(s: CrossroadsScenario) = update { it.copy(crossroads = saveScenario(it.crossroads, s)) }

    fun removeCrossroads(id: String) = update { it.copy(crossroads = it.crossroads.filter { s -> s.id != id }) }

    fun setCrossroadsBrief(t: ComparisonTable?) = update { it.copy(crossroadsBrief = t?.let { table -> keepDoorsOpen(table, nowIso()) }) }

    /** The narrative on the device only: validated sentences, [] when none survived, null without a model. */
    suspend fun narrateCrossroads(t: ComparisonTable, language: String): List<NarrativeSentence>? {
        if (services.device.availability() != ModelAvailability.AVAILABLE) return null
        // readText is the device-only port: the table never goes to the cloud.
        val reply = runCatching { services.device.readText(phi(narrativePrompt(t, language))) }.getOrNull() ?: return emptyList()
        return validateNarrative(reply, t)
    }

    // ---------- trials ----------

    fun toggleSaved(nctId: String) = update { toggleSaved(it, nctId) }

    fun setTrialNote(nctId: String, note: String) = update { s ->
        s.copy(trialNotes = if (note.isBlank()) s.trialNotes - nctId else s.trialNotes + (nctId to note.take(2000)))
    }

    suspend fun sendReport(nctId: String, category: ReportCategory, comment: String?) = services.reports.send(nctId, category, comment)

    // ---------- model ----------

    suspend fun refreshModel() {
        val a = runCatching { services.device.availability() }.getOrDefault(ModelAvailability.UNAVAILABLE)
        _view.update { it.copy(modelAvailability = a) }
    }

    private val downloading = java.util.concurrent.atomic.AtomicBoolean(false)

    /** Downloads the on-device model (AICore); one download at a time, recorded in the ledger. */
    suspend fun downloadModel() {
        if (!downloading.compareAndSet(false, true)) return
        try {
            _view.update { it.copy(modelProgress = 0, modelAvailability = ModelAvailability.DOWNLOADING) }
            val a = try {
                services.device.download { bytes -> _view.update { it.copy(modelProgress = bytes) } }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                runCatching { services.device.availability() }.getOrDefault(ModelAvailability.UNAVAILABLE)
            }
            _view.update { it.copy(modelAvailability = a, modelProgress = null) }
        } finally {
            downloading.set(false)
        }
    }

    // ---------- brief ----------

    /** [extra]: what Visit Loop adds to the brief (its agenda and the visit date). */
    fun buildBrief(extra: Map<String, kotlinx.serialization.json.JsonElement> = emptyMap()): kotlinx.serialization.json.JsonObject? {
        val v = _view.value
        val insights = v.insights ?: return null
        val brief = withSymptomStory(
            buildBrief(v.state.facts, insights.results, v.programs, insights.impacts, insights.calendar, v.doorChecks, nowIso(), v.bundleVersion, crossroads = v.state.crossroadsBrief),
            briefSymptomStory(v.state.pulse, services.clock.today()),
        )
        return if (extra.isEmpty()) brief else kotlinx.serialization.json.JsonObject(brief + extra)
    }

    suspend fun shareBrief(extra: Map<String, kotlinx.serialization.json.JsonElement> = emptyMap()): SharedBrief {
        check(_view.value.config.on(Feature.SHARE_LINK)) { "turned-off" }
        val brief = buildBrief(extra) ?: error("no-brief")
        val gen = generation
        val ref = services.relay.share(phi(brief), BRIEF_TTL_DAYS)
        check(gen == generation) { "session changed" }
        val share = SharedBrief(ref.id, ref.key, nowIso(), ref.expiresAt)
        update { it.copy(shares = (listOf(share) + it.shares).take(10)) }
        briefShared()
        return share
    }

    suspend fun checkAnswers(): Int {
        val now = Instant.parse(nowIso())
        val gen = generation
        val found = state.shares.filter { runCatching { Instant.parse(it.expiresAt) > now }.getOrDefault(false) }.flatMap { share ->
            runCatching { services.relay.answers(share.id, share.key) }.getOrDefault(emptyList())
                .mapNotNull(::parseReply).filter { it.answers.isNotEmpty() }.map { AnswerSet(share, it) }
        }
        if (gen != generation) return 0
        _view.update { it.copy(answers = found) }
        return found.sumOf { it.reply.answers.size }
    }

    fun applyAnswer(share: SharedBrief, a: CareTeamAnswer) {
        val source = FactSource(DocumentKind.CARE_TEAM, date = services.clock.today(), ref = "brief/${share.id}")
        update { it.copy(facts = setFact(it.facts, a.fact, FactInput(a.value, a.observedAt), FactMethod.CARE_TEAM, nowIso(), source)) }
    }

    fun markReviewed(share: SharedBrief) = update { s ->
        s.copy(shares = s.shares.map { if (it.id == share.id) it.copy(reviewedAt = nowIso()) else it })
    }

    // ---------- privacy ----------

    fun setAutoWipe(days: Int?) = update { it.copy(autoWipeDays = days) }
    fun markAirplaneOffered() = update { it.copy(airplaneOffered = true) }
    fun dismissChanges() = update { it.copy(changes = emptyList()) }

    /**
     * Panic Wipe (PRV-10): every workspace on this device. Each profile's vault, then the
     * account's own (key first, then records), then a fresh empty vault for the same owner.
     */
    suspend fun wipe() {
        // Detach first, before any suspension: no queued write can reach the old vault from here
        // on. A write already running holds the vault's lock, so the wipe below runs after it.
        screeningJob?.cancel()
        resumeJob?.cancel()
        generation++
        resetPortal()
        val old = vault
        val main = mainVault
        vault = null
        mainVault = null
        val uid = owner
        val people = _view.value.profiles.list
        screener.clear()
        _view.update {
            it.copy(state = PatientState(), answers = emptyList(), doorChecks = emptyList(), screening = ScreeningRun(), ledger = emptyList(), timeline = null, profiles = ProfilesIndex())
        }
        recompute()
        services.reminders?.cancelAll()
        services.ledger.bind(null)
        if (uid != null) for (p in people) services.openVault(profileOwner(uid, p.id)).wipe()
        old?.wipe()
        if (main !== old) main?.wipe()
        if (uid != null) {
            val fresh = services.openVault(uid)
            services.ledger.bind(fresh)
            mainVault = fresh
            vault = fresh
        }
    }

    fun close() { unsubscribeLedger?.invoke(); screeningJob?.cancel(); resumeJob?.cancel() }
}

/** A success or an error code, without exceptions. */
sealed interface Either<out T, out E> {
    data class Ok<T>(val value: T) : Either<T, Nothing>
    data class Err<E>(val error: E) : Either<Nothing, E>
}
