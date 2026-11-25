// Results Before the Call on Android (mirror apps/web/src/application/results/ResultsProvider.tsx).
// It reads and writes only the open workspace's own state (through PatientController), reads
// reports and photos ONLY_ON_DEVICE, and asks the public test explainer (PREFER_IN_CLOUD) only with
// prompts built from the public test table. Every async path captures the workspace token before
// its first suspend point and drops its result if the workspace changed; a delivery is merged into
// the LATEST results, never written from the snapshot it was read against.
package app.inclusion.application

import app.inclusion.domain.results.PublicTestPrompt
import app.inclusion.records.PublicDrugPrompt
import app.inclusion.records.ReportGlossary
import app.inclusion.records.demoFeed
import app.inclusion.records.narrativePhotoPrompt
import app.inclusion.records.narrativePrompt
import app.inclusion.records.parseFhirText
import app.inclusion.records.resourcesOf
import app.inclusion.records.validatePhoto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.JsonObject

// ---------- ports ----------

/** One portal read: the resources (JSON text) and the token state to keep, sealed, for next time. */
data class PortalPull(val resources: String, val session: JsonObject)

/**
 * Re-pulling the patient portal (SMART on FHIR) for new results, with `offline_access`: the refresh
 * token is kept in the vault, the access token only in memory for one read. null from [pull] means
 * the portal gave no usable refresh token: the patient signs in again.
 */
interface ResultsPortalPort {
    val name: String
    val synthetic: Boolean
    suspend fun begin(): String
    suspend fun complete(redirect: String): PortalPull
    suspend fun pull(session: JsonObject): PortalPull?
    fun isOwnRedirect(redirect: String): Boolean
    fun cancel()
}

data class Explanation(val text: String, val source: InferenceSource)

/**
 * The public test explainer: its own model instance that PREFERS THE CLOUD, falling back to the
 * on-device model. Its only input is a [PublicTestPrompt]. null: no model answered (the built-in
 * glossary entry is shown). Every call is in the privacy ledger with the source the SDK reports.
 */
interface TestExplainerPort {
    /** [allowCloud] is false in a demo: a demo never spends on a cloud model (on-device, then the glossary). */
    suspend fun explain(prompt: PublicTestPrompt, allowCloud: Boolean = true): Explanation?

    /**
     * Visit Loop's "What is capecitabine?" on the same cloud-preferring instance. Its only input is a
     * [PublicDrugPrompt], buildable from the RxNorm table only. The default answers nothing (glossary).
     */
    suspend fun explain(prompt: PublicDrugPrompt, allowCloud: Boolean = true): Explanation? = null
}

class ResultsServices(
    val explainer: TestExplainerPort,
    val portal: ResultsPortalPort? = null,
    /** Health Connect medical records; new results are found by the diff on each read. */
    val medical: MedicalRecordsPort? = null,
    val device: DeviceModelPort,
    val ocr: TextRecognitionPort? = null,
    val data: RecordsData,
    val clock: Clock,
    val terms: () -> ReportGlossary,
    /** Calm mode: a quiet system notification when results have been held for two days. */
    val reminders: RemindersPort? = null,
    val newId: () -> String = { "d-" + java.util.UUID.randomUUID().toString().take(12) },
    /** Whether the app is visible: Gemini Nano only answers then, so a background check skips it. */
    val foreground: StateFlow<Boolean>? = null,
)

sealed interface CheckOutcome {
    data class New(val id: String) : CheckOutcome
    data class NothingNew(val backfill: Int) : CheckOutcome
    data class Failed(val reason: CheckFailure) : CheckOutcome
}

enum class CheckFailure { NO_SOURCE, RECONNECT, NOT_FHIR, DEMO_ONLY, DISABLED, MODEL_UNAVAILABLE, UNREADABLE, FAILED, WORKSPACE_CHANGED }

sealed interface ExplainOutcome {
    data class Model(val source: InferenceSource, val text: String) : ExplainOutcome
    /** No model answered: the precompiled glossary entry (resultsTests_<id>_body). */
    data object Glossary : ExplainOutcome
}

data class ResultsInbox(
    val results: ResultsVault,
    val unread: Int,
    val held: Int,
    val reminderDue: Boolean,
    val portalConnected: Boolean,
    /** Trials whose doors moved with results added since the Doors section was last opened. */
    val doorNews: List<String> = emptyList(),
)

class ResultsController(private val patient: PatientController, private val services: ResultsServices) {
    private val _lastOutcome = MutableStateFlow<CheckOutcome?>(null)

    /** What the last portal sign-in for results brought (shown on the New results screen). */
    val lastOutcome: StateFlow<CheckOutcome?> = _lastOutcome.asStateFlow()

    private fun sampleResources(id: String?): List<JsonObject>? =
        id?.let { services.data.sample(it) }?.let { resourcesOf(it.bundle) }

    /** The inbox of a state: what the vault holds, or the first history seeded from the facts. */
    fun resultsOf(s: PatientState): ResultsVault =
        ResultsJson.decode(s.results) ?: seedResults(s.facts, sampleResources(s.sampleId))

    fun inbox(s: PatientState): ResultsInbox {
        val r = resultsOf(s)
        val waiting = unread(r)
        val held = waiting.count { it.status == DeliveryStatus.HELD }
        val due = reminderDue(r, services.clock.nowIso()) || (r.remindedAt != null && held > 0)
        return ResultsInbox(r, waiting.count { it.status == DeliveryStatus.NEW }, held, due, r.portal != null, doorNews(r))
    }

    private val state get() = patient.view.value.state

    /** Applies a change to the latest results of the workspace [token] belongs to. */
    private fun write(token: Int, f: (ResultsVault, PatientState) -> Pair<ResultsVault, PatientState?>): Boolean {
        val ok = patient.updateIf(token) { s ->
            val (r, next) = f(resultsOf(s), s)
            (next ?: s).copy(results = ResultsJson.encode(r))
        }
        if (ok) syncHoldReminder(resultsOf(state))
        return ok
    }

    /** Schedules (or cancels) the quiet "something is waiting" notification for held results. */
    private fun syncHoldReminder(r: ResultsVault) {
        val reminders = services.reminders ?: return
        val at = holdReminderAt(r)
        when {
            at == null -> reminders.cancel(HOLD_REMINDER_KEY)
            // Already due: it has fired (or is about to); scheduling again would post it twice.
            at.isAfter(java.time.Instant.parse(services.clock.nowIso())) -> reminders.schedule(HOLD_REMINDER_KEY, at.toEpochMilli())
        }
    }

    private suspend fun run(token: Int, resources: List<JsonObject>, source: DeliverySource, label: String, portal: JsonObject? = null, dropped: Int = 0): CheckOutcome {
        val s = state
        val base = resultsOf(s)
        val snapshot = if (portal != null) base.copy(portal = portal) else base
        val out = ingest(
            snapshot, s.facts, services.data.drugs,
            IngestInput(resources, source, label, services.newId(), services.clock.nowIso(), services.clock.today(), ::readWithModel, dropped),
        )
        // The latest results, not the snapshot: a change made while the delivery was read is kept.
        if (!write(token) { latest, _ -> mergeOutcome(latest, base, out) to null }) return CheckOutcome.Failed(CheckFailure.WORKSPACE_CHANGED)
        return when (out) {
            is IngestOutcome.New -> CheckOutcome.New(out.delivery.id)
            is IngestOutcome.NothingNew -> CheckOutcome.NothingNew(out.backfill)
        }
    }

    private suspend fun readWithModel(text: String): String? {
        // In the background Gemini Nano refuses to run; the report is read again when the inbox opens.
        if (services.foreground?.value == false) return null
        if (services.device.availability() != ModelAvailability.AVAILABLE) return null
        // ONLY_ON_DEVICE: a report's text never leaves this device.
        return services.device.readText(phi(narrativePrompt(text)))
    }

    private fun parse(text: String): List<JsonObject>? = runCatching { parseFhirText(text) }.getOrNull()

    /** Demo: the synthetic portal delivers the sample patient's next results. */
    private suspend fun checkDemo(token: Int): CheckOutcome {
        val cursor = resultsOf(state).demoCursor
        val next = demoFeed(state.sampleId).getOrNull(cursor) ?: return CheckOutcome.NothingNew(0)
        val out = run(token, next.resources, DeliverySource.DEMO, next.label)
        if (out !is CheckOutcome.Failed) write(token) { r, _ -> r.copy(demoCursor = cursor + 1) to null }
        return out
    }

    /** "Check for new results": the demo feed, the connected portal, or Health Connect. */
    suspend fun check(): CheckOutcome {
        val token = patient.workspaceToken()
        val v = patient.view.value
        if (v.isDemo) return checkDemo(token)
        val session = resultsOf(v.state).portal
        val portal = services.portal
        if (session != null && portal != null) {
            val pulled = try { portal.pull(session) } catch (_: Exception) { return CheckOutcome.Failed(CheckFailure.FAILED) }
                ?: return CheckOutcome.Failed(CheckFailure.RECONNECT)
            val resources = parse(pulled.resources) ?: return CheckOutcome.NothingNew(0)
            return run(token, resources, DeliverySource.PORTAL, portal.name, portal = pulled.session)
        }
        val medical = services.medical
        if (medical != null && medical.status() == MedicalRecordsStatus.AVAILABLE) return checkHealth(token)
        return CheckOutcome.Failed(CheckFailure.NO_SOURCE)
    }

    /** Health Connect: reads the medical records again; the diff shows only what is new. */
    suspend fun checkHealth(token: Int = patient.workspaceToken()): CheckOutcome {
        val medical = services.medical ?: return CheckOutcome.Failed(CheckFailure.NO_SOURCE)
        val text = try { medical.read(syntheticOnly = patient.view.value.isDemo) } catch (_: Exception) { return CheckOutcome.Failed(CheckFailure.FAILED) }
        val resources = parse(text) ?: return CheckOutcome.NothingNew(0)
        return run(token, resources, DeliverySource.HEALTH, "Health Connect")
    }

    /** The workspace the results sign-in started in; its records never land in another. */
    @Volatile private var signInToken: Int? = null

    /** Starts the portal sign-in for results; returns the URL to open, or null. */
    suspend fun connectPortal(): String? {
        val portal = services.portal ?: return null
        if (patient.view.value.isDemo && !portal.synthetic) return null
        val token = patient.workspaceToken()
        signInToken = token
        val url = runCatching { portal.begin() }.getOrNull() ?: return null
        // The person switched profile, demo or account while the sign-in was prepared.
        if (patient.workspaceToken() != token) { portal.cancel(); signInToken = null; return null }
        return url
    }

    /** Whether a portal redirect belongs to the results sign-in (and not to the records import). */
    fun ownsRedirect(redirect: String): Boolean = services.portal?.isOwnRedirect(redirect) == true

    suspend fun completePortal(redirect: String): CheckOutcome = completePortalInner(redirect).also { _lastOutcome.value = it }

    private suspend fun completePortalInner(redirect: String): CheckOutcome {
        val token = patient.workspaceToken()
        val portal = services.portal ?: return CheckOutcome.Failed(CheckFailure.NO_SOURCE)
        // Bound to the workspace that started the sign-in: after a profile, demo or account switch
        // nothing is read, and the pending sign-in is forgotten.
        val started = signInToken
        signInToken = null
        if (started != token) { portal.cancel(); return CheckOutcome.Failed(CheckFailure.WORKSPACE_CHANGED) }
        val pulled = try { portal.complete(redirect) } catch (_: Exception) { return CheckOutcome.Failed(CheckFailure.FAILED) }
        val resources = parse(pulled.resources) ?: run {
            write(token) { r, _ -> r.copy(portal = pulled.session) to null }
            return CheckOutcome.NothingNew(0)
        }
        return run(token, resources, DeliverySource.PORTAL, portal.name, portal = pulled.session)
    }

    suspend fun importFile(text: String, name: String): CheckOutcome {
        val token = patient.workspaceToken()
        if (patient.view.value.isDemo) return CheckOutcome.Failed(CheckFailure.DEMO_ONLY)
        val resources = parse(text) ?: return CheckOutcome.Failed(CheckFailure.NOT_FHIR)
        return run(token, resources, DeliverySource.FILE, name)
    }

    /** A photo of a paper report, read on the device; sentences must be found by the on-device OCR. */
    suspend fun snapPhoto(image: Any, name: String): CheckOutcome {
        val token = patient.workspaceToken()
        val v = patient.view.value
        if (v.isDemo) return CheckOutcome.Failed(CheckFailure.DEMO_ONLY)
        if (!v.config.on(Feature.REPORT_SNAP)) return CheckOutcome.Failed(CheckFailure.DISABLED)
        if (services.device.availability() != ModelAvailability.AVAILABLE) return CheckOutcome.Failed(CheckFailure.MODEL_UNAVAILABLE)
        val photo = phi(image)
        val reply = try { services.device.readImage(narrativePhotoPrompt(), photo) } catch (_: Exception) { return CheckOutcome.Failed(CheckFailure.UNREADABLE) }
        val words = runCatching { services.ocr?.read(photo) }.getOrNull()?.lines?.joinToString(" ") { it.text }
        val read = validatePhoto(reply, words, services.clock.today(), services.newId())
        if (read.resources.isEmpty()) return CheckOutcome.Failed(CheckFailure.UNREADABLE)
        return run(token, read.resources, DeliverySource.PHOTO, name, dropped = read.dropped)
    }

    /** The patient adds a delivery's values to their facts; the doors they moved are kept with it. */
    fun addToFacts(id: String): Delivery? {
        val token = patient.workspaceToken()
        val s = state
        val d = resultsOf(s).deliveries.firstOrNull { it.id == id }?.takeIf { it.status != DeliveryStatus.ADDED } ?: return null
        val at = services.clock.nowIso()
        val doors = doorsFor(patient.currentScreenInput(), s.facts, d.candidates, at)
        val added = d.copy(status = DeliveryStatus.ADDED, addedAt = at, doors = doors)
        val ok = write(token) { r, latest ->
            val results = r.copy(deliveries = r.deliveries.map { if (it.id == id) added else it })
            if (d.candidates.isEmpty()) results to null
            else results to latest.copy(
                facts = factsWith(latest.facts, d.candidates, at),
                sources = latest.sources + SourceRecord(sourceKind(d.source), d.label, at, d.candidates.map { it.id }.toSet().size),
            )
        }
        return added.takeIf { ok }
    }

    private fun sourceKind(s: DeliverySource) = when (s) {
        DeliverySource.DEMO -> SourceKind.SAMPLE
        DeliverySource.FILE -> SourceKind.FILE
        DeliverySource.PHOTO -> SourceKind.PHOTO
        DeliverySource.PORTAL, DeliverySource.HEALTH -> SourceKind.PORTAL
    }

    private fun change(f: (ResultsVault) -> ResultsVault) = write(patient.workspaceToken()) { r, _ -> f(r) to null }

    fun markSeen(id: String) = change { markSeen(it, id) }

    /** The patient left the inbox: what it showed as new is now opened. */
    fun markAllSeen() {
        if (resultsOf(state).deliveries.any { it.status == DeliveryStatus.NEW }) change { app.inclusion.application.markAllSeen(it) }
    }

    /** The patient opened the Doors section: the Doors tab stops showing door news. */
    fun doorsSeen() {
        if (doorNews(resultsOf(state)).isNotEmpty()) change { markDoorsSeen(it, services.clock.nowIso()) }
    }

    /** Reports that arrived while nothing could read them are read on the device when the inbox opens. */
    suspend fun rereadPending() {
        val token = patient.workspaceToken()
        if (rereadReportsNeeded(resultsOf(state)).not()) return
        if (services.device.availability() != ModelAvailability.AVAILABLE) return
        val changed = rereadReports(resultsOf(state), ::readWithModel).associateBy { it.id }
        if (changed.isEmpty()) return
        write(token) { latest, _ ->
            latest.copy(deliveries = latest.deliveries.map { d -> changed[d.id]?.let { d.copy(reports = it.reports) } ?: d }) to null
        }
    }

    private fun rereadReportsNeeded(r: ResultsVault) = r.deliveries.any { d ->
        (d.status == DeliveryStatus.NEW || d.status == DeliveryStatus.HELD) && d.reports.any { it.reading.method == app.inclusion.records.ReadingMethod.NONE }
    }

    /**
     * The periodic background check (Android has no Health Connect change notice for medical
     * records, so only a connected portal is re-pulled, with its refresh token, on the device).
     * Never in a demo. True when something arrived that the patient may see now: results calm mode
     * holds are not announced (its own reminder comes after two days).
     */
    suspend fun backgroundCheck(): Boolean {
        if (!patient.awaitWorkspace()) return false
        val v = patient.view.value
        if (v.isDemo || services.portal == null || resultsOf(v.state).portal == null) return false
        val out = check() as? CheckOutcome.New ?: return false
        return resultsOf(state).deliveries.firstOrNull { it.id == out.id }?.status == DeliveryStatus.NEW
    }

    /** Whether the background check has anything to do here (an account with a connected portal). */
    fun backgroundCheckWanted(v: PatientView = patient.view.value): Boolean =
        v.ready && !v.isDemo && services.portal != null && resultsOf(v.state).portal != null

    /** The heading of the questions for the care team (names the next visit's clinician). */
    fun questionsHeading(next: Visit?): ResultQuestion = app.inclusion.application.questionsHeading(next)
    fun setCalm(mode: CalmMode) = change { setCalm(it, mode) }
    fun teamCalled() = change(::release)
    fun remindLater() = change { snooze(it, services.clock.nowIso()) }
    fun markReminded() = change { it.copy(remindedAt = services.clock.nowIso()) }

    suspend fun explain(testId: String, language: String): ExplainOutcome {
        val prompt = PublicTestPrompt.of(testId, language) ?: return ExplainOutcome.Glossary
        val r = runCatching { services.explainer.explain(prompt, allowCloud = !patient.view.value.isDemo) }.getOrNull() ?: return ExplainOutcome.Glossary
        return ExplainOutcome.Model(r.source, r.text)
    }

    fun questions(d: Delivery, s: PatientState): List<ResultQuestion> = deliveryQuestions(d, resultsOf(s).labs, services.terms())

    fun agenda(s: PatientState): List<AgendaContribution> = resultsAgendaItems(resultsOf(s), services.clock.nowIso(), services.terms())
}
