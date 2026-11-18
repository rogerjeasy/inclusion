// The patient workspace (mirror apps/web/src/application/patient/PatientProvider.tsx): opens the
// vault of whoever is signed in, keeps the state, derives results and simulators, and runs every
// patient action. Every change is persisted at once; writes are serialized and bound to the vault
// they belong to, so one user's state can never land in another's vault.
package app.inclusion.application

import app.inclusion.domain.DeidentifiedSummary
import app.inclusion.domain.engine.CalendarEntry
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.EngineConfig
import app.inclusion.domain.engine.FactImpact
import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.IncrementalScreen
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.LocationProfile
import app.inclusion.domain.engine.NearMiss
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.eligibilityCalendar
import app.inclusion.domain.engine.nearMisses
import app.inclusion.domain.engine.oneFactAway
import app.inclusion.domain.engine.screen
import app.inclusion.domain.engine.summarize
import app.inclusion.records.Candidate
import app.inclusion.records.DocumentKind
import app.inclusion.records.DrugTable
import app.inclusion.records.FactCounts
import app.inclusion.records.FactMethod
import app.inclusion.records.FactSource
import app.inclusion.records.FhirInputError
import app.inclusion.records.NoteDoc
import app.inclusion.records.SamplePatient
import app.inclusion.records.Timeline
import app.inclusion.records.ZipIndex
import app.inclusion.records.confirmAll
import app.inclusion.records.confirmFact
import app.inclusion.records.countFacts
import app.inclusion.records.engineFacts
import app.inclusion.records.forge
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
import app.inclusion.records.validateLens
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Instant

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
)

/** The ledger lives in the vault of whoever is signed in. */
interface BindableLedger : LedgerPort {
    suspend fun bind(vault: VaultPort?)
}

enum class ImportError { NOT_JSON, NOT_FHIR, EMPTY, DEMO_ONLY, NOTHING_FOUND }
enum class TravelError { ZIP_INVALID, ZIP_UNKNOWN }

data class ImportSummary(val facts: Int, val notes: Int, val fromModel: Int)

data class ScreeningRun(val running: Boolean = false, val event: ScreeningEvent? = null, val stats: ScreeningStats? = null)

data class PatientInsights(
    val results: ScreeningResults,
    val impacts: List<FactImpact>,
    val calendar: List<CalendarEntry>,
    val nearMisses: List<NearMiss>,
)

data class AnswerSet(val share: SharedBrief, val reply: CareTeamReply)

data class TrialsStatus(val sync: TrialsSync? = null, val loading: Boolean = true)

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
) {
    val programsById: Map<String, CriteriaProgram> by lazy { programs.associateBy { it.nctId } }
    val bundleVersion: Int? get() = (trials.sync as? TrialsSync.Ready)?.bundle?.version
}

const val BRIEF_TTL_DAYS = 7

class PatientController(private val services: PatientServices, private val scope: CoroutineScope) {
    private val _view = MutableStateFlow(PatientView())
    val view: StateFlow<PatientView> = _view.asStateFlow()

    private var vault: VaultPort? = null
    private var owner: String? = null
    /** Re-checks only the trials an edit can affect (MAT-11). */
    private val screener = IncrementalScreen()
    private var screeningJob: Job? = null
    private val writes = Channel<Triple<VaultPort, Int, PatientState>>(Channel.CONFLATED)

    /**
     * Bumped on every session change and wipe. Async work captures it and drops its result when the
     * session changed meanwhile, so one user's data never lands in another's state or vault.
     */
    @Volatile private var generation = 0
    private var unsubscribeLedger: (() -> Unit)? = null

    init {
        scope.launch {
            for ((v, gen, s) in writes) if (v === vault && gen == generation) runCatching { v.set(PATIENT_KEY, PatientJson.encode(s)) }
        }
        unsubscribeLedger = services.ledger.subscribe { scope.launch { _view.update { it.copy(ledger = services.ledger.list()) } } }
    }

    private val state get() = _view.value.state

    // ---------- session ----------

    /** Opens the vault of whoever is signed in (null: signed out). */
    fun bindSession(user: SessionUser?) {
        val uid = user?.uid
        if (uid == owner) return
        owner = uid
        generation++
        val gen = generation
        screeningJob?.cancel()
        vault = null
        screener.clear()
        _view.value = PatientView(trials = _view.value.trials, programs = _view.value.programs, modelAvailability = _view.value.modelAvailability)
        if (uid == null) { scope.launch { services.ledger.bind(null) }; return }
        val v = services.openVault(uid)
        scope.launch {
            var loaded = PatientJson.decode(runCatching { v.get(PATIENT_KEY) }.getOrNull())
            if (shouldAutoWipe(loaded, services.clock.nowIso())) { v.wipe(); loaded = PatientState() }
            services.ledger.bind(v)
            if (owner != uid || gen != generation) return@launch
            vault = v
            commit(user.anonymous) { loaded.copy(lastUsedAt = services.clock.nowIso()) }
            _view.update { it.copy(ready = true, isDemo = user.anonymous, ledger = services.ledger.list()) }
        }
    }

    /** Loads the trial list and reads the model's readiness (call at start-up). */
    fun start() {
        scope.launch { services.config.refresh() }
        scope.launch { refreshModel() }
        scope.launch {
            val sync = services.trials.sync()
            val programs = if (sync is TrialsSync.Ready) runCatching { services.trials.programs() }.getOrDefault(emptyList()) else emptyList()
            _view.update { it.copy(trials = TrialsStatus(sync, false), programs = programs) }
            recompute()
        }
    }

    // ---------- state ----------

    private fun commit(isDemo: Boolean = _view.value.isDemo, f: (PatientState) -> PatientState) {
        _view.update { it.copy(state = f(it.state), isDemo = isDemo) }
        recompute()
        vault?.let { writes.trySend(Triple(it, generation, state)) }
    }

    private fun update(f: (PatientState) -> PatientState) = commit(f = f)

    private fun profile(s: PatientState) = s.travel?.let { LocationProfile(it.lat, it.lon, it.radiusKm.toDouble()) }

    private fun screenInput(): ScreenInput {
        val v = _view.value
        return ScreenInput(engineFacts(v.state.facts), v.programs, profile(v.state), v.state.verdicts, services.clock.today(), EngineConfig(services.config.shortlistSize()))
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
        val changes = if (s.lastBundleVersion != null && s.lastBundleVersion != version) watchChanges(s.lastGroups, groups, version, services.clock.nowIso()) else emptyList()
        _view.update { it.copy(state = it.state.copy(lastGroups = groups, lastBundleVersion = version, changes = (changes + it.state.changes).take(50))) }
        vault?.let { writes.trySend(Triple(it, generation, state)) }
    }

    // ---------- records ----------

    private fun addCandidates(cands: List<Candidate>, kind: SourceKind, label: String) {
        val at = services.clock.nowIso()
        update { s -> s.copy(facts = forge(s.facts, cands, at), sources = s.sources + SourceRecord(kind, label, at, cands.map { it.id }.toSet().size)) }
    }

    /** Runs the on-device Pathology Lens over notes the rules have read; adds only what they missed. */
    private suspend fun lensPass(notes: List<NoteDoc>): List<Candidate> {
        if (services.device.availability() != ModelAvailability.AVAILABLE) return emptyList()
        return notes.take(12).flatMap { n ->
            runCatching {
                val reply = services.device.readText(phi(lensPrompt(n.text)))
                newOnly(readNote(n), validateLens(reply, n.document, n.title, n.date, n.ref, n.text).candidates)
            }.getOrDefault(emptyList())
        }
    }

    /** A synthetic sample patient's FHIR bundle (debug Health Connect loader). */
    fun sampleBundle(id: String): kotlinx.serialization.json.JsonObject? = services.data.sample(id)?.bundle

    suspend fun loadSample(id: String): ImportSummary {
        val s = services.data.sample(id) ?: return ImportSummary(0, 0, 0)
        val at = services.clock.nowIso()
        val imp = mapFhir(resourcesOf(s.bundle), services.clock.today(), services.data.drugs)
        val point = services.data.zip.lookup(s.zip)
        screeningJob?.cancel()
        // A sample replaces whatever is on the device: synthetic data never mixes with anything else.
        update { prev ->
            PatientState(
                privacy = prev.privacy,
                cloudConsentAt = prev.cloudConsentAt,
                autoWipeDays = prev.autoWipeDays,
                facts = forge(emptyMap(), imp.candidates + s.intake, at),
                sources = listOf(SourceRecord(SourceKind.SAMPLE, s.name, at, imp.candidates.map { it.id }.toSet().size)),
                travel = point?.let { TravelProfile(s.zip, s.radiusKm, it.lat, it.lon) },
                lastUsedAt = at,
                sampleId = s.id,
            )
        }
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

    /** Report Snap: [image] is an android.graphics.Bitmap; read on the device only. */
    suspend fun readPhoto(image: Any, title: String): Either<ImportSummary, ImportError> {
        if (_view.value.isDemo) return Either.Err(ImportError.DEMO_ONLY)
        if (services.device.availability() != ModelAvailability.AVAILABLE) return Either.Err(ImportError.NOTHING_FOUND)
        val gen = generation
        return runCatching {
            val reply = services.device.readImage(photoPrompt(), phi(image))
            if (gen != generation) return Either.Err(ImportError.NOTHING_FOUND)
            val found = validateLens(reply, DocumentKind.REPORT_PHOTO, title).candidates
            if (found.isEmpty()) Either.Err(ImportError.NOTHING_FOUND) else {
                addCandidates(found, SourceKind.PHOTO, title)
                Either.Ok(ImportSummary(found.size, 1, found.size))
            }
        }.getOrElse { Either.Err(ImportError.NOTHING_FOUND) }
    }

    // ---------- facts ----------

    fun confirm(id: String) = update { it.copy(facts = confirmFact(it.facts, id, services.clock.nowIso())) }
    fun confirmAllFacts() = update { it.copy(facts = confirmAll(it.facts, services.clock.nowIso())) }
    fun setFactValue(id: String, input: FactInput) = update { it.copy(facts = setFact(it.facts, id, input, FactMethod.PATIENT, services.clock.nowIso())) }
    fun remove(id: String) = update { it.copy(facts = removeFact(it.facts, id)) }
    fun resolve(id: String, choice: Candidate) = update { it.copy(facts = resolveConflict(it.facts, id, choice, services.clock.nowIso())) }

    fun applyTimeline(t: Timeline) {
        val at = services.clock.nowIso()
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
        // The demo never uses the cloud: its questions are answered by the demo pack (cost control).
        if (_view.value.isDemo && mode == PrivacyMode.CLOUD_BACKUP) return
        if (mode == PrivacyMode.DEVICE_ONLY) {
            // Takes effect immediately, even mid-screening (PRV-01).
            screeningJob?.cancel()
            update { it.copy(privacy = PrivacyMode.DEVICE_ONLY) }
        } else {
            update { it.copy(privacy = PrivacyMode.CLOUD_BACKUP, cloudConsentAt = services.clock.nowIso()) }
        }
    }

    // ---------- screening ----------

    fun runScreening() {
        val v = _view.value
        if (v.screening.running || v.programs.isEmpty()) return
        screeningJob?.cancel()
        _view.update { it.copy(screening = ScreeningRun(running = true)) }
        val bundleVersion = v.bundleVersion
        val gen = generation
        val demo = v.isDemo
        screeningJob = scope.launch {
            try {
                val input = screenInput()
                // Demo: answers prepared in advance replace model calls; leftovers stay on the device.
                var verdicts = state.verdicts
                var prepared = 0
                if (demo && bundleVersion != null) {
                    val pack = parseDemoPack(runCatching { services.trials.demoPack(bundleVersion) }.getOrNull())
                    packVerdicts(pack, state.sampleId, input.facts, bundleVersion, services.clock.nowIso())?.let {
                        prepared = it.size
                        verdicts = it + verdicts
                    }
                }
                fun mode() = if (demo) PrivacyMode.DEVICE_ONLY else state.privacy
                val out = runScreening(
                    facts = input.facts,
                    programs = input.trials,
                    profile = input.profile,
                    verdicts = verdicts,
                    now = input.now,
                    mode = mode(),
                    // The dial is re-read on every call, so switching it off stops the cloud at once.
                    judge = object : JudgePort {
                        override suspend fun judge(summary: DeidentifiedSummary, batch: app.inclusion.domain.engine.JudgeBatch, mode: PrivacyMode) =
                            services.judge.judge(summary, batch, mode())
                    },
                    config = input.config,
                    onEvent = { e -> _view.update { it.copy(screening = it.screening.copy(event = e)) } },
                    onCheckpoint = { verdicts -> if (gen == generation) update { it.copy(verdicts = verdicts) } },
                )
                if (gen != generation) return@launch
                update {
                    it.copy(
                        verdicts = out.verdicts,
                        lastScreening = ScreeningRecord(services.clock.nowIso(), out.stats.trials, out.stats.judgedOnDevice, out.stats.judgedInCloud, out.stats.unknown, bundleVersion),
                    )
                }
                val stats = if (demo) out.stats.copy(prepared = prepared) else out.stats
                _view.update { it.copy(screening = ScreeningRun(false, ScreeningEvent.Done(stats), stats)) }
            } finally {
                _view.update { if (it.screening.running) it.copy(screening = it.screening.copy(running = false)) else it }
            }
        }
    }

    fun cancelScreening() { screeningJob?.cancel() }

    // ---------- Door Check ----------

    fun doorCheck(q: DoorCheckQuery, newLine: Boolean = true): DoorCheckSummary? {
        val insights = _view.value.insights ?: return null
        val open = insights.results.trials.count { it.group != Group.NOT_A_MATCH }
        return runCatching { runDoorCheck(screenInput(), _view.value.programs, q, services.data.drugs, open, newLine) }.getOrNull()
    }

    fun rememberDoorCheck(s: DoorCheckSummary) =
        _view.update { v -> v.copy(doorChecks = (listOf(s) + v.doorChecks.filter { it.therapyClass != s.therapyClass }).take(3)) }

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

    suspend fun downloadModel() {
        _view.update { it.copy(modelProgress = 0) }
        val a = services.device.download { bytes -> _view.update { it.copy(modelProgress = bytes) } }
        _view.update { it.copy(modelAvailability = a, modelProgress = null) }
    }

    // ---------- brief ----------

    fun buildBrief(): kotlinx.serialization.json.JsonObject? {
        val v = _view.value
        val insights = v.insights ?: return null
        return buildBrief(v.state.facts, insights.results, v.programs, insights.impacts, insights.calendar, v.doorChecks, services.clock.nowIso(), v.bundleVersion)
    }

    suspend fun shareBrief(): SharedBrief {
        val brief = buildBrief() ?: error("no-brief")
        val gen = generation
        val ref = services.relay.share(phi(brief), BRIEF_TTL_DAYS)
        check(gen == generation) { "session changed" }
        val share = SharedBrief(ref.id, ref.key, services.clock.nowIso(), ref.expiresAt)
        update { it.copy(shares = (listOf(share) + it.shares).take(10)) }
        return share
    }

    suspend fun checkAnswers(): Int {
        val now = Instant.parse(services.clock.nowIso())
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
        update { it.copy(facts = setFact(it.facts, a.fact, FactInput(a.value, a.observedAt), FactMethod.CARE_TEAM, services.clock.nowIso(), source)) }
    }

    fun markReviewed(share: SharedBrief) = update { s ->
        s.copy(shares = s.shares.map { if (it.id == share.id) it.copy(reviewedAt = services.clock.nowIso()) else it })
    }

    // ---------- privacy ----------

    fun setAutoWipe(days: Int?) = update { it.copy(autoWipeDays = days) }
    fun markAirplaneOffered() = update { it.copy(airplaneOffered = true) }
    fun dismissChanges() = update { it.copy(changes = emptyList()) }

    /** Panic Wipe: the vault's key first, then its records; then a fresh vault for the same owner. */
    suspend fun wipe() {
        // Detach first, before any suspension: no queued write can reach the old vault from here
        // on. A write already running holds the vault's lock, so the wipe below runs after it.
        screeningJob?.cancel()
        generation++
        val old = vault
        vault = null
        val uid = owner
        _view.update { it.copy(state = PatientState(), answers = emptyList(), doorChecks = emptyList(), screening = ScreeningRun(), ledger = emptyList(), timeline = null) }
        recompute()
        services.ledger.bind(null)
        old?.wipe()
        if (uid != null) {
            val fresh = services.openVault(uid)
            services.ledger.bind(fresh)
            vault = fresh
        }
    }


    fun close() { unsubscribeLedger?.invoke(); screeningJob?.cancel() }
}

/** A success or an error code, without exceptions. */
sealed interface Either<out T, out E> {
    data class Ok<T>(val value: T) : Either<T, Nothing>
    data class Err<E>(val error: E) : Either<Nothing, E>
}
