// Results Before the Call: the inbox use cases (RBC-02 to RBC-07), mirroring
// apps/web/src/application/results (state.ts, inbox.ts, questions.ts, announce.ts, agenda.ts).
// New resources from any source (portal re-pull, Health Connect, a FHIR file, a photo, the demo
// feed) go through one path: LOINC mapping, diff against the vault, narrative reading on the
// device, a delivery. Nothing is added to the facts until the patient says so.
package app.inclusion.application

import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.results.LabValue
import app.inclusion.domain.results.PUBLIC_TESTS
import app.inclusion.domain.results.RangeFlag
import app.inclusion.domain.results.RangeMove
import app.inclusion.domain.results.ReportStub
import app.inclusion.domain.results.ResultDoorChanges
import app.inclusion.domain.results.TestCategory
import app.inclusion.domain.results.ChangeKind
import app.inclusion.domain.results.HeldResults
import app.inclusion.domain.results.NarrativeReport
import app.inclusion.domain.results.diffResults
import app.inclusion.domain.results.flag
import app.inclusion.domain.results.labKey
import app.inclusion.domain.results.publicTest
import app.inclusion.domain.results.reportKey
import app.inclusion.domain.results.resultDoorChanges
import app.inclusion.domain.results.stub
import app.inclusion.domain.results.testForFact
import app.inclusion.domain.results.trendOf
import app.inclusion.records.Candidate
import app.inclusion.records.DrugTable
import app.inclusion.records.EMPTY_READING
import app.inclusion.records.FactStatus
import app.inclusion.records.FactStore
import app.inclusion.records.ForgedFact
import app.inclusion.records.NarrativeReading
import app.inclusion.records.ReportGlossary
import app.inclusion.records.ResultTerm
import app.inclusion.records.confirmFact
import app.inclusion.records.engineFacts
import app.inclusion.records.forge
import app.inclusion.records.mapFhir
import app.inclusion.records.readNarrativeRules
import app.inclusion.records.resultsOf
import app.inclusion.records.validateNarrative
import kotlinx.serialization.json.JsonObject
import java.time.Instant

enum class CalmMode { AFTER_CALL, EXPLAIN }

enum class DeliverySource { PORTAL, DEMO, FILE, PHOTO, HEALTH }

enum class DeliveryStatus { NEW, HELD, SEEN, ADDED }

data class ReadReport(val report: NarrativeReport, val reading: NarrativeReading)

data class Delivery(
    val id: String,
    val at: String,
    val source: DeliverySource,
    val label: String,
    val labs: List<LabValue>,
    val reports: List<ReadReport>,
    val backfill: Int,
    val candidates: List<Candidate>,
    val status: DeliveryStatus,
    val doors: ResultDoorChanges? = null,
    val addedAt: String? = null,
    val dropped: Int = 0,
)

data class ResultsVault(
    val calm: CalmMode? = null,
    val labs: List<LabValue> = emptyList(),
    val reports: List<ReportStub> = emptyList(),
    val deliveries: List<Delivery> = emptyList(),
    val demoCursor: Int = 0,
    /** The portal's token state, sealed in the vault with everything else. */
    val portal: JsonObject? = null,
    val remindAt: String? = null,
    val remindedAt: String? = null,
    /** When the patient last opened the Doors section (its tab shows door news added after this). */
    val doorsSeenAt: String? = null,
)

const val MAX_DELIVERIES = 20
const val MAX_HISTORY = 600
const val HOLD_REMINDER_DAYS = 2L
const val AGENDA_WINDOW_DAYS = 60L

fun unread(r: ResultsVault) = r.deliveries.filter { it.status == DeliveryStatus.NEW || it.status == DeliveryStatus.HELD }

fun reminderDue(r: ResultsVault, nowIso: String): Boolean {
    val at = r.remindAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return false
    if (r.remindedAt != null) return false
    return !Instant.parse(nowIso).isBefore(at) && r.deliveries.any { it.status == DeliveryStatus.HELD }
}

/** The system reminder's opaque job key (WorkManager sees this and a time, nothing else). */
const val HOLD_REMINDER_KEY = "results-hold"

/**
 * When the quiet system reminder for held results should fire: only while calm mode holds
 * something and the person has not been reminded yet. Null: no reminder should be scheduled.
 */
fun holdReminderAt(r: ResultsVault): Instant? {
    if (r.calm != CalmMode.AFTER_CALL || r.remindedAt != null) return null
    if (r.deliveries.none { it.status == DeliveryStatus.HELD }) return null
    return r.remindAt?.let { runCatching { Instant.parse(it) }.getOrNull() }
}

/** The care team has called: held results are shown, the reminder is cleared. */
fun release(r: ResultsVault) = r.copy(
    remindAt = null,
    remindedAt = null,
    deliveries = r.deliveries.map { if (it.status == DeliveryStatus.HELD) it.copy(status = DeliveryStatus.NEW) else it },
)

/** Switching to "show with explanations" releases anything held. */
fun setCalm(r: ResultsVault, calm: CalmMode) = if (calm == CalmMode.EXPLAIN) release(r).copy(calm = calm) else r.copy(calm = calm)

fun markSeen(r: ResultsVault, id: String) =
    r.copy(deliveries = r.deliveries.map { if (it.id == id && it.status == DeliveryStatus.NEW) it.copy(status = DeliveryStatus.SEEN) else it })

private fun instant(iso: String?): Instant = iso?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: Instant.MIN

/**
 * Door news for the Doors tab (mirror web doorNews): the trials whose doors moved (opened, closed,
 * shifted, or a rule that now passes or no longer passes) with results added since the Doors
 * section was last opened. Sorted, without repeats.
 */
fun doorNews(r: ResultsVault): List<String> {
    val seen = instant(r.doorsSeenAt)
    val ids = sortedSetOf<String>()
    for (d in r.deliveries) {
        val doors = d.doors ?: continue
        if (d.status != DeliveryStatus.ADDED || instant(d.addedAt) <= seen) continue
        for (x in doors.opened + doors.closed + doors.shifted) ids += x.nctId
        for (g in doors.rules) ids += g.nowPass + g.nowFail
    }
    return ids.toList()
}

/** The Doors section was opened; never earlier than the newest addition (clock skew). */
fun markDoorsSeen(r: ResultsVault, at: String): ResultsVault {
    var seen = at
    for (d in r.deliveries) if (d.status == DeliveryStatus.ADDED && d.addedAt != null && instant(d.addedAt) > instant(seen)) seen = d.addedAt
    return r.copy(doorsSeenAt = seen)
}

/** The patient left the inbox: every delivery shown as new is now opened. */
fun markAllSeen(r: ResultsVault): ResultsVault =
    if (r.deliveries.none { it.status == DeliveryStatus.NEW }) r
    else r.copy(deliveries = r.deliveries.map { if (it.status == DeliveryStatus.NEW) it.copy(status = DeliveryStatus.SEEN) else it })

fun snooze(r: ResultsVault, nowIso: String) =
    r.copy(remindedAt = null, remindAt = Instant.parse(nowIso).plusSeconds(HOLD_REMINDER_DAYS * 86_400).toString())

// ---------- ingest ----------

private val RATIO_FACTS = setOf("bilirubin_x_uln", "ast_x_uln", "alt_x_uln")

private fun factRefs(facts: FactStore): List<String> =
    facts.values.flatMap { f -> (listOf(f.candidate) + f.conflicts).mapNotNull { it.source.ref } }

fun heldOf(r: ResultsVault, facts: FactStore) = HeldResults(r.labs, r.reports, factRefs(facts))

/** The first history: the facts' lab values and, for a sample patient, its synthetic records. */
fun seedResults(facts: FactStore, sampleResources: List<JsonObject>?): ResultsVault {
    val labs = ArrayList<LabValue>()
    val reports = ArrayList<ReportStub>()
    if (sampleResources != null) {
        val r = resultsOf(sampleResources)
        labs += r.labs
        reports += r.reports.map { it.stub() }
    }
    for (f in facts.values) {
        val test = testForFact(f.id) ?: continue
        val date = f.candidate.observedAt ?: f.source.date ?: continue
        val v = (f.value as? RawValue.Num)?.value ?: continue
        if (f.id in RATIO_FACTS || labs.any { it.code == test.id && it.date == date }) continue
        labs += LabValue(test.id, v, "", date, ref = f.source.ref)
    }
    return ResultsVault(labs = labs, reports = reports)
}

data class IngestInput(
    val resources: List<JsonObject>,
    val source: DeliverySource,
    val label: String,
    val id: String,
    val nowIso: String,
    val today: String,
    /** The on-device model's reading of a report without section headers (ONLY_ON_DEVICE), or null. */
    val readWithModel: (suspend (String) -> String?)? = null,
    val dropped: Int = 0,
)

sealed interface IngestOutcome {
    val results: ResultsVault
    data class New(val delivery: Delivery, override val results: ResultsVault) : IngestOutcome
    data class NothingNew(override val results: ResultsVault, val backfill: Int) : IngestOutcome
}

private suspend fun readReport(text: String, model: (suspend (String) -> String?)?): NarrativeReading {
    val rules = readNarrativeRules(text)
    if (rules.method != app.inclusion.records.ReadingMethod.NONE || model == null) return rules
    return try {
        model(text)?.let { validateNarrative(it, text) } ?: EMPTY_READING
    } catch (_: Exception) {
        EMPTY_READING
    }
}

/**
 * Reads again the reports of unread deliveries that nothing could read when they arrived (no
 * section headers, and no on-device model then: a background check runs without Gemini Nano).
 * Returns only the deliveries whose reading changed; empty when nothing did.
 */
suspend fun rereadReports(r: ResultsVault, model: suspend (String) -> String?): List<Delivery> =
    r.deliveries.filter { d ->
        (d.status == DeliveryStatus.NEW || d.status == DeliveryStatus.HELD) &&
            d.reports.any { it.reading.method == app.inclusion.records.ReadingMethod.NONE }
    }.mapNotNull { d ->
        val reports = d.reports.map { rr ->
            if (rr.reading.method != app.inclusion.records.ReadingMethod.NONE) rr else rr.copy(reading = readReport(rr.report.text, model))
        }
        d.copy(reports = reports).takeIf { reports != d.reports }
    }

suspend fun ingest(results: ResultsVault, facts: FactStore, drugs: DrugTable, input: IngestInput): IngestOutcome {
    val incoming = resultsOf(input.resources)
    val diff = diffResults(heldOf(results, facts), incoming.labs, incoming.reports)
    val history = results.copy(
        labs = (results.labs + diff.newLabs + diff.backfillLabs).takeLast(MAX_HISTORY),
        reports = (results.reports + (diff.newReports + diff.backfillReports).map { it.stub() }).takeLast(MAX_HISTORY),
    )
    val backfill = diff.backfillLabs.size + diff.backfillReports.size
    if (diff.newLabs.isEmpty() && diff.newReports.isEmpty()) return IngestOutcome.NothingNew(history, backfill)
    val reports = diff.newReports.map { ReadReport(it, readReport(it.text, input.readWithModel)) }
    val refs = (diff.newLabs.mapNotNull { it.ref } + diff.newReports.mapNotNull { it.ref }).toSet()
    val candidates = mapFhir(input.resources, input.today, drugs).candidates.filter { it.source.ref != null && it.source.ref in refs }
    val held = results.calm == CalmMode.AFTER_CALL
    val delivery = Delivery(
        id = input.id, at = input.nowIso, source = input.source, label = input.label,
        labs = diff.newLabs, reports = reports, backfill = backfill, candidates = candidates,
        status = if (held) DeliveryStatus.HELD else DeliveryStatus.NEW, dropped = input.dropped,
    )
    val remindAt = if (held && history.remindAt == null) Instant.parse(input.nowIso).plusSeconds(HOLD_REMINDER_DAYS * 86_400).toString() else history.remindAt
    return IngestOutcome.New(
        delivery,
        history.copy(deliveries = (listOf(delivery) + history.deliveries).take(MAX_DELIVERIES), remindAt = remindAt),
    )
}

/**
 * Merges an ingest (computed from [snapshot]) into the LATEST results: only the history items and
 * delivery it added, never the snapshot-derived state, so anything changed meanwhile is kept.
 */
fun mergeOutcome(latest: ResultsVault, snapshot: ResultsVault, outcome: IngestOutcome): ResultsVault {
    val labKeys = latest.labs.map { labKey(it.code, it.date, it.value) }.toSet()
    val repKeys = latest.reports.map { reportKey(it.kind, it.date, it.title) }.toSet()
    val labs = outcome.results.labs.drop(snapshot.labs.size).filter { labKey(it.code, it.date, it.value) !in labKeys }
    val reports = outcome.results.reports.drop(snapshot.reports.size).filter { reportKey(it.kind, it.date, it.title) !in repKeys }
    val delivery = (outcome as? IngestOutcome.New)?.delivery
    val portal = if (outcome.results.portal !== snapshot.portal) outcome.results.portal else latest.portal
    return latest.copy(
        labs = (latest.labs + labs).takeLast(MAX_HISTORY),
        reports = (latest.reports + reports).takeLast(MAX_HISTORY),
        deliveries = if (delivery != null && latest.deliveries.none { it.id == delivery.id }) (listOf(delivery) + latest.deliveries).take(MAX_DELIVERIES) else latest.deliveries,
        remindAt = if (delivery?.status == DeliveryStatus.HELD) latest.remindAt ?: outcome.results.remindAt else latest.remindAt,
        portal = portal,
    )
}

/** The facts after the patient adds a delivery's values; the newest lab becomes the confirmed fact. */
fun factsWith(facts: FactStore, candidates: List<Candidate>, at: String): FactStore {
    val labs = LinkedHashMap<String, Candidate>()
    val others = ArrayList<Candidate>()
    for (c in candidates) {
        if (testForFact(c.id) == null) others += c
        else if ((labs[c.id]?.observedAt ?: "") <= (c.observedAt ?: "")) labs[c.id] = c
    }
    var next = forge(facts, others, at)
    for (id in others.map { it.id }.toSet()) next = confirmFact(next, id, at)
    val out = next.toMutableMap()
    for ((id, c) in labs) {
        val current = out[id]
        if (current != null && (current.candidate.observedAt ?: "") > (c.observedAt ?: "")) continue
        out[id] = ForgedFact(c, FactStatus.CONFIRMED, emptyList(), at)
    }
    return out
}

/** Door changes for adding these values: the engine before and after, on the same input. */
fun doorsFor(input: ScreenInput, facts: FactStore, candidates: List<Candidate>, at: String): ResultDoorChanges? {
    if (input.trials.isEmpty() || candidates.isEmpty()) return null
    return runCatching {
        resultDoorChanges(input.copy(facts = engineFacts(facts)), engineFacts(factsWith(facts, candidates, at)), candidates.map { it.id }.distinct())
    }.getOrNull()
}

// ---------- questions ----------

data class ResultQuestion(val id: String, val key: String, val params: Map<String, String> = emptyMap())

private const val MAX_QUOTE = 140
private fun clip(s: String) = if (s.length > MAX_QUOTE) s.take(MAX_QUOTE - 1).trimEnd() + "…" else s
private fun abbr(code: String) = publicTest(code)?.abbr ?: code
private fun jsNum(x: Double) = if (x == Math.floor(x) && kotlin.math.abs(x) < 1e15) x.toLong().toString() else x.toString()

fun reportQuestions(r: ReadReport, terms: ReportGlossary): List<ResultQuestion> {
    val ref = r.report.ref ?: "${r.report.code}:${r.report.date}"
    val out = ArrayList<ResultQuestion>()
    r.reading.changes.firstOrNull()?.let { out += ResultQuestion("change:$ref", "inbox.q.whatChanged", mapOf("quote" to clip(it))) }
    if (r.reading.comparison.isNotEmpty() || r.reading.changes.isNotEmpty()) out += ResultQuestion("compare:$ref", "inbox.q.compareLast")
    val words = LinkedHashSet<String>()
    for (s in r.reading.impression + r.reading.changes) for (seg in terms.segments(s)) {
        val t = seg.term
        if (t is ResultTerm.Report && t.id != "impression" && t.id != "comparison") words += seg.text.lowercase()
    }
    for (w in words.take(2)) out += ResultQuestion("term:$ref:$w", "inbox.q.term", mapOf("term" to w))
    out += ResultQuestion("next:$ref", "inbox.q.nextSteps")
    out += ResultQuestion("trials:$ref", "inbox.q.trials")
    return out
}

fun labQuestions(labs: List<LabValue>, history: List<LabValue>, doors: ResultDoorChanges?): List<ResultQuestion> {
    val out = ArrayList<ResultQuestion>()
    val seen = HashSet<String>()
    for (l in labs) {
        if (!seen.add(l.code)) continue
        val f = l.flag()
        if (f == RangeFlag.LOW || f == RangeFlag.HIGH) out += ResultQuestion("outside:${l.code}:${l.date}", "inbox.q.labOutside", mapOf("test" to abbr(l.code)))
        val c = trendOf(history.filter { it.date <= l.date }, l.code).change
        if (c != null && c.kind != ChangeKind.FIRST && c.kind != ChangeKind.SAME && c.from != null) {
            out += ResultQuestion("trend:${l.code}:${l.date}", "inbox.q.labChange", mapOf("test" to abbr(l.code), "from" to jsNum(c.from!!), "to" to jsNum(c.to)))
        }
    }
    if (doors != null && doors.rules.isNotEmpty()) out += ResultQuestion("doors:${labs.firstOrNull()?.date ?: ""}", "inbox.q.labTrials")
    return out
}

fun deliveryQuestions(d: Delivery, history: List<LabValue>, terms: ReportGlossary): List<ResultQuestion> =
    (labQuestions(d.labs, history, d.doors) + d.reports.flatMap { reportQuestions(it, terms) }).distinctBy { it.id }

private const val MAX_CLINICIAN = 60

/**
 * The questions' heading (mirror web questionsHeading): "Questions for Dr. Patel" when the next
 * visit names who it is with, otherwise "Questions for your care team". Keys use the web's dots.
 */
fun questionsHeading(next: Visit?): ResultQuestion {
    val name = next?.clinician?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
    if (name.isEmpty()) return ResultQuestion("heading", "inbox.questions.title")
    val clipped = if (name.length > MAX_CLINICIAN) name.take(MAX_CLINICIAN - 1).trimEnd() + "…" else name
    return ResultQuestion("heading", "inbox.questions.titleFor", mapOf("name" to clipped))
}

// ---------- door announcements ----------

data class DoorAnnouncement(val category: TestCategory, val lab: LabValue, val back: Boolean, val nowPass: List<String>, val nowFail: List<String>)

fun doorAnnouncements(d: Delivery, history: List<LabValue>): List<DoorAnnouncement> {
    val doors = d.doors ?: return emptyList()
    val order = PUBLIC_TESTS.withIndex().associate { it.value.id to it.index }
    return doors.rules.mapNotNull { r ->
        val lab = d.labs.filter { l -> PUBLIC_TESTS.firstOrNull { it.id == l.code }?.let { it.category == r.category && it.fact != null } == true }
            .sortedBy { order[it.code] ?: 0 }.firstOrNull() ?: return@mapNotNull null
        val change = trendOf(history.filter { it.date <= lab.date }, lab.code).change
        DoorAnnouncement(r.category, lab, change?.range == RangeMove.BACK_IN_RANGE, r.nowPass, r.nowFail)
    }
}

// ---------- agenda ----------

private val URGENCY = mapOf(
    "inbox.q.labOutside" to 2, "inbox.q.whatChanged" to 2, "inbox.q.labChange" to 1, "inbox.q.labTrials" to 1,
    "inbox.q.compareLast" to 1, "inbox.q.term" to 0, "inbox.q.nextSteps" to 1, "inbox.q.trials" to 1,
)

/** What new results add to the next visit's agenda. Held results (calm mode) are not spelled out. */
fun resultsAgendaItems(results: ResultsVault?, nowIso: String, terms: ReportGlossary): List<AgendaContribution> {
    if (results == null) return emptyList()
    val since = Instant.parse(nowIso).minusSeconds(AGENDA_WINDOW_DAYS * 86_400)
    val recent = results.deliveries.filter { d -> runCatching { !Instant.parse(d.at).isBefore(since) }.getOrDefault(false) }
    val out = ArrayList<AgendaContribution>()
    val held = recent.filter { it.status == DeliveryStatus.HELD }
    if (held.isNotEmpty()) out += AgendaContribution("results:held", AgendaKind.RESULT, 1, "inbox.agenda.held", agendaParams(mapOf("count" to "${held.size}")), held.joinToString(",") { it.id })
    // Newest first: each lab test is asked about once, from the newest delivery that has it (as on the web).
    val shown = recent.filter { it.status != DeliveryStatus.HELD }
        .sortedByDescending { runCatching { Instant.parse(it.at) }.getOrDefault(Instant.EPOCH) }
    val labsCovered = HashSet<String>()
    var labTrialsAsked = false
    var doorsShown = false
    for (d in shown) {
        for (q in deliveryQuestions(d, results.labs, terms)) {
            val parts = q.id.split(':')
            if ((parts[0] == "outside" || parts[0] == "trend") && parts.size > 1 && parts[1] in labsCovered) continue
            if (q.key == "inbox.q.labTrials") { if (labTrialsAsked) continue; labTrialsAsked = true }
            out += AgendaContribution("results:${q.id}", if (q.key == "inbox.q.labTrials") AgendaKind.DOOR else AgendaKind.RESULT, URGENCY[q.key] ?: 1, q.key, agendaParams(q.params), d.id)
        }
        for (l in d.labs) labsCovered += l.code
        for (r in d.reports) if (r.reading.method == app.inclusion.records.ReadingMethod.NONE) {
            out += AgendaContribution("results:unread:${r.report.ref ?: "${r.report.code}:${r.report.date}"}", AgendaKind.UNKNOWN, 1, "inbox.agenda.unread", agendaParams(mapOf("date" to r.report.date)), d.id)
        }
        // Doors: only the newest delivery that moved any.
        val doors = d.doors ?: continue
        if (doorsShown || (doors.closed.isEmpty() && doors.opened.isEmpty())) continue
        doorsShown = true
        if (doors.closed.isNotEmpty()) out += AgendaContribution("results:closed:${d.id}", AgendaKind.DOOR, 2, "inbox.agenda.doorsClosed", agendaParams(mapOf("count" to "${doors.closed.size}")), doors.closed.joinToString(",") { it.nctId })
        if (doors.opened.isNotEmpty()) out += AgendaContribution("results:opened:${d.id}", AgendaKind.DOOR, 1, "inbox.agenda.doorsOpened", agendaParams(mapOf("count" to "${doors.opened.size}")), doors.opened.joinToString(",") { it.nctId })
    }
    return out.distinctBy { it.id }.sortedWith(compareByDescending<AgendaContribution> { it.urgency }.thenBy { it.id })
}

/** The shared agenda params: a count as a number, everything else as text (web convention). */
internal fun agendaParams(p: Map<String, String>): Map<String, kotlinx.serialization.json.JsonPrimitive> =
    p.mapValues { (k, v) -> if (k == "count") v.toIntOrNull()?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonPrimitive(v) else kotlinx.serialization.json.JsonPrimitive(v) }
