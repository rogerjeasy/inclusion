// Visit Loop's use cases (mirror apps/web/src/application/patient/VisitLoopProvider.tsx): the
// ranked agenda, visits with a morning-of local reminder, the After-Visit Summary read ON THE DEVICE
// ONLY (text, or a photo through Firebase AI Logic's on-device model), the patient's item-by-item
// confirmation, the re-screening summary and the proactive Door Check. No decision is a model's.
package app.inclusion.application

import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.factsRead
import app.inclusion.records.AvsReading
import app.inclusion.records.Candidate
import app.inclusion.records.DocumentKind
import app.inclusion.records.PublicDrugPrompt
import app.inclusion.records.SampleAfterVisits
import app.inclusion.records.avsPrompt
import app.inclusion.records.mergeReadings
import app.inclusion.records.readAvsRules
import app.inclusion.records.validateAvs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

enum class SummaryError { DEMO_ONLY, DISABLED, EMPTY, MODEL_UNAVAILABLE, NOTHING_FOUND }

data class SummaryReading(val reading: AvsReading, val method: String, val visitId: String?, val fromModel: Int, val unchecked: Boolean)

data class SummaryChoice(
    val answers: List<Candidate>,
    val medications: List<PlannedMedication>,
    val procedures: List<Pair<String, String>>,
    val nextVisit: String? = null,
)

data class SaveOutcome(val rescreened: Int, val nowPossible: Int, val facts: Int, val medications: Int, val alerts: List<DoorAlert>)

/** "What is capecitabine?": what answered the public question. */
sealed interface DrugExplainOutcome {
    data class Model(val source: InferenceSource, val text: String) : DrugExplainOutcome
    /** No model answered: the built-in entry for the drug's class (visitLoop_drugGlossary_<class>). */
    data class Glossary(val therapyClass: String?) : DrugExplainOutcome
}

/** The agenda's wording polished on the device: accepted rewrites by line ID, or no model here. */
sealed interface PolishOutcome {
    data class Polished(val lines: Map<String, String>) : PolishOutcome
    data object Unavailable : PolishOutcome
}

class VisitLoopController(
    private val patient: PatientController,
    private val services: PatientServices,
    private val contributors: List<AgendaContributor> = AgendaContributors.all,
    /** The local hour now (for the morning-of reminder); injectable for tests. */
    private val hour: () -> Int = { java.time.LocalTime.now().hour },
    /** The public explainer (the same PREFER_IN_CLOUD instance as Results Before the Call's). */
    private val explainer: TestExplainerPort? = null,
) {
    private val v get() = patient.view.value
    private val today get() = services.clock.today()
    private fun nowIso() = services.clock.nowIso()
    private fun newId() = "v" + (1..10).joinToString("") { (services.random() * 36).toInt().coerceIn(0, 35).toString(36) }

    val loop: VisitLoopState get() = v.state.visitLoop

    fun upcoming(): List<Visit> = upcomingVisits(loop, today)
    fun next(): Visit? = nextVisit(loop, today)
    fun alerts(): List<DoorAlert> = activeAlerts(loop, today)

    /** The ranked agenda: Visit Loop's own items plus every registered contributor's. */
    fun agenda(view: PatientView = v): List<AgendaContribution> {
        val i = view.insights
        val ctx = AgendaContext(view.state, i, today)
        val extra = contributors.flatMap { c -> runCatching { c(ctx) }.getOrDefault(emptyList()) }
        return buildAgenda(i?.impacts.orEmpty(), i?.calendar.orEmpty(), i?.nearMisses.orEmpty(), view.state.visitLoop.alerts, today, extra, openQuestions(view))
    }

    private fun openQuestions(view: PatientView): List<Pair<String, Int>> {
        val i = view.insights ?: return emptyList()
        val known = view.state.facts.filterValues { it.status == app.inclusion.records.FactStatus.CONFIRMED }.keys
        return careTeamQuestions(i.results, i.impacts, known, 20).mapNotNull { q -> q.openIn?.takeIf { q.settles == 0 }?.let { q.fact to it } }
    }

    /** Facts the agenda asks about: One Fact Away first, then the brief's other open questions. */
    fun openFacts(view: PatientView = v): List<String> {
        val i = view.insights ?: return emptyList()
        val known = view.state.facts.filterValues { it.status == app.inclusion.records.FactStatus.CONFIRMED }.keys
        return careTeamQuestions(i.results, i.impacts, known, 20).map { it.fact }
    }

    // ---------- visits and the morning-of reminder ----------

    private fun schedule(visit: Visit) {
        val port = services.reminders ?: return
        val day = runCatching { LocalDate.parse(visit.date) }.getOrNull() ?: return
        val fireAt = day.atTime(MORNING_HOUR + 1, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val now = Instant.parse(nowIso()).toEpochMilli()
        if (fireAt > now) port.schedule(visitReminderKey(visit), fireAt)
    }

    private fun unschedule(visit: Visit) = services.reminders?.cancel(visitReminderKey(visit))

    fun addVisit(input: VisitInput): VisitError? {
        val id = newId()
        val (next, err) = addVisit(loop, input, id, nowIso())
        if (err != null) return err
        patient.updateVisitLoop { addVisit(it, input, id, nowIso()).first }
        next.visits.firstOrNull { it.id == id }?.let(::schedule)
        return null
    }

    fun editVisit(id: String, input: VisitInput): VisitError? {
        val (next, err) = editVisit(loop, id, input)
        if (err != null) return err
        loop.visits.firstOrNull { it.id == id }?.let(::unschedule)
        patient.updateVisitLoop { editVisit(it, id, input).first }
        next.visits.firstOrNull { it.id == id }?.let(::schedule)
        return null
    }

    fun deleteVisit(id: String) {
        loop.visits.firstOrNull { it.id == id }?.let(::unschedule)
        patient.updateVisitLoop { deleteVisit(it, id) }
    }

    /** Demo: a synthetic visit today, so the whole loop can be played. */
    fun addSampleVisit() {
        if (!v.isDemo) return
        addVisit(VisitInput(today, SampleAfterVisits.VISIT_TIME, SampleAfterVisits.VISIT_CLINICIAN, SampleAfterVisits.VISIT_PLACE))
    }

    /** Visits whose morning has come and that were not announced yet; marks them (in-app banner). */
    fun takeDueReminders(): List<Visit> {
        val due = dueVisitReminders(loop, today, hour())
        if (due.isNotEmpty()) patient.updateVisitLoop { markVisitsNotified(it, due.map { d -> d.id }, nowIso()) }
        return due
    }

    // ---------- after the visit ----------

    /** The demo patient's synthetic summary, if this is a demo with one. */
    fun sample(): String? = if (v.isDemo) v.state.sampleId?.let { SampleAfterVisits.TEXTS[it] } else null

    private fun visitFor(visitId: String?) = visitId?.let { id -> loop.visits.firstOrNull { it.id == id } }

    suspend fun readText(raw: String, title: String, visitId: String? = null): Either<SummaryReading, SummaryError> {
        val text = raw.trim()
        if (text.isEmpty()) return Either.Err(SummaryError.EMPTY)
        // The demo reads only its own synthetic summary: no real person's words enter a demo.
        if (v.isDemo && text != sample()?.trim()) return Either.Err(SummaryError.DEMO_ONLY)
        val date = visitFor(visitId)?.date?.takeIf { it <= today } ?: today
        val open = openFacts()
        val rules = readAvsRules(text, DocumentKind.CLINICAL_NOTE, title, date, open, services.data.drugs)
        var model = AvsReading()
        if (v.config.on(Feature.LENS_MODEL) && runCatching { services.device.availability() }.getOrNull() == ModelAvailability.AVAILABLE) {
            // Device-only port: the summary never reaches the cloud, whatever the Privacy Dial says.
            runCatching { services.device.readText(phi(avsPrompt(open, text))) }.getOrNull()?.let {
                model = validateAvs(it, text, DocumentKind.CLINICAL_NOTE, title, date, open, services.data.drugs)
            }
        }
        val reading = mergeReadings(rules, model)
        if (reading.isEmpty) return Either.Err(SummaryError.NOTHING_FOUND)
        return Either.Ok(SummaryReading(reading, "TEXT", visitId, reading.size - rules.size, unchecked = false))
    }

    /** [image] is an android.graphics.Bitmap; read on the device only (ONLY_ON_DEVICE). */
    suspend fun readPhoto(image: Any, title: String, visitId: String? = null): Either<SummaryReading, SummaryError> {
        if (v.isDemo) return Either.Err(SummaryError.DEMO_ONLY)
        if (!v.config.on(Feature.REPORT_SNAP)) return Either.Err(SummaryError.DISABLED)
        if (runCatching { services.device.availability() }.getOrNull() != ModelAvailability.AVAILABLE) return Either.Err(SummaryError.MODEL_UNAVAILABLE)
        val date = visitFor(visitId)?.date?.takeIf { it <= today } ?: today
        val open = openFacts()
        val photo = phi(image)
        // The device's own text recognition, when present: the rules read its words and every
        // quote the model gives is checked against them.
        val ocr = runCatching { services.ocr?.read(photo) }.getOrNull()?.text?.takeIf { it.isNotBlank() }
        val rules = ocr?.let { readAvsRules(it, DocumentKind.REPORT_PHOTO, title, date, open, services.data.drugs) } ?: AvsReading()
        val model = runCatching { services.device.readImage(avsPrompt(open, null), photo) }.getOrNull()
            ?.let { validateAvs(it, ocr, DocumentKind.REPORT_PHOTO, title, date, open, services.data.drugs) } ?: AvsReading()
        val reading = mergeReadings(rules, model)
        if (reading.isEmpty) return Either.Err(SummaryError.NOTHING_FOUND)
        return Either.Ok(SummaryReading(reading, "PHOTO", visitId, reading.size - rules.size, unchecked = ocr == null))
    }

    /**
     * Saves only what the patient confirmed, then reports the re-screening and runs the proactive
     * Door Check for each newly planned or started medicine class.
     */
    fun save(r: SummaryReading, choice: SummaryChoice, label: String): SaveOutcome {
        val before: Map<String, Group> = v.insights?.results?.trials?.associate { it.nctId to it.group }.orEmpty()
        patient.saveConfirmedFacts(choice.answers, if (r.method == "PHOTO") SourceKind.PHOTO else SourceKind.NOTE, label)
        val record = AfterVisitRecord(newId(), nowIso(), r.visitId, r.method, choice.answers.size, choice.medications, choice.procedures, choice.nextVisit)
        val from = visitFor(r.visitId)
        patient.updateVisitLoop { it.copy(afterVisits = (listOf(record) + it.afterVisits).take(20)) }
        choice.nextVisit?.let { d -> if (loop.visits.none { it.date == d }) addVisit(VisitInput(d, null, from?.clinician ?: "", from?.place ?: "")) }
        // The controller re-screens synchronously on every change (MAT-11), so insights are current.
        val after = v.insights
        val saved = choice.answers.map { it.id }.toSet()
        val rescreened = if (saved.isEmpty()) 0 else v.programs.count { p -> factsRead(p).any { it in saved } }
        val distances = after?.results?.trials?.associate { it.nctId to it.distanceKm }.orEmpty()
        val alerts = proactiveDoorChecks(choice.medications.map { MedicationMention(it.drug, it.status) }, alerts().map { it.therapyClass }, services.data.drugs)
            .mapNotNull { c ->
                val summary = patient.doorCheck(DoorCheckQuery.TherapyClass(c.therapyClass), true) ?: return@mapNotNull null
                patient.rememberDoorCheck(summary.copy(label = c.drug))
                doorAlert(summary, c.drug, distances, today, nowIso(), choice.medications.firstOrNull { it.therapyClass == c.therapyClass }?.startOn)
            }
        if (alerts.isNotEmpty()) patient.updateVisitLoop { withAlerts(it, alerts) }
        val rs = after?.let { rescreenSummary(before, it.results, rescreened) } ?: RescreenSummary(0, 0)
        return SaveOutcome(rs.rescreened, rs.nowPossible, choice.answers.size, choice.medications.size, alerts)
    }

    fun dismissAlert(therapyClass: String) = patient.updateVisitLoop { dismissAlert(it, therapyClass, nowIso()) }

    /** What goes into the shared brief: the agenda (keys and values only) and the visit date. */
    fun briefExtras(visit: Visit? = next()): Map<String, JsonElement> = buildMap {
        val agenda = agenda()
        if (agenda.isNotEmpty()) put("agenda", JsonArray(agenda.take(20).map { VisitLoopJson.contribution(it, withSource = false) }))
        visit?.let { put("visitDate", JsonPrimitive(it.date)) }
    }

    /** Shares the brief with this agenda through the encrypted Round-Trip link. */
    suspend fun shareAgenda(visit: Visit? = next()): SharedBrief = patient.shareBrief(briefExtras(visit))

    // ---------- the hybrid extras ----------

    /**
     * The public drug explainer: only the drug's public name from the RxNorm table is asked (never a
     * dose, a date or a note). A demo never asks the cloud.
     */
    suspend fun explainDrug(drug: String, language: String): DrugExplainOutcome {
        val prompt = PublicDrugPrompt.of(drug, language, services.data.drugs) ?: return DrugExplainOutcome.Glossary(null)
        val token = patient.workspaceToken()
        val r = explainer?.let { e -> runCatching { e.explain(prompt, allowCloud = !v.isDemo) }.getOrNull() }
        // Public text only, and nothing is written; still, an answer is not shown in another workspace.
        if (r == null || token != patient.workspaceToken()) return DrugExplainOutcome.Glossary(prompt.therapyClass)
        return DrugExplainOutcome.Model(r.source, r.text)
    }

    /** Optional polishing of the agenda's wording, ON THE DEVICE only; failed lines keep their wording. */
    suspend fun polishAgenda(lines: List<AgendaLine>, language: String): PolishOutcome {
        val prompt = polishPrompt(lines, language) ?: return PolishOutcome.Polished(emptyMap())
        if (runCatching { services.device.availability() }.getOrNull() != ModelAvailability.AVAILABLE) return PolishOutcome.Unavailable
        val token = patient.workspaceToken()
        // readText is the device-only port: the agenda's lines never go to the cloud.
        val reply = runCatching { services.device.readText(phi(prompt)) }.getOrNull() ?: return PolishOutcome.Polished(emptyMap())
        if (token != patient.workspaceToken()) return PolishOutcome.Polished(emptyMap())
        val json = runCatching { Json.parseToJsonElement(reply) }.getOrNull()
        return PolishOutcome.Polished(validatePolish(lines, json))
    }
}
