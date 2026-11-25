// Visit Loop (mirror apps/web/src/application/patient/visitLoop.ts and agendaContribution.ts):
// visits, the morning-of reminder, the ranked pre-visit agenda and the proactive Door Check.
// Pure and deterministic; checked by packages/conformance/visits on every platform.
package app.inclusion.application

import app.inclusion.domain.engine.CalendarEntry
import app.inclusion.domain.engine.FactImpact
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.NearMiss
import app.inclusion.domain.engine.NearMissReason
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.records.DrugTable
import app.inclusion.records.primaryClass
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import java.time.LocalDate

// ---------- agenda contributions (the shape every feature exports) ----------

enum class AgendaKind(val json: String, val order: Int) {
    SYMPTOM("symptom", 0), UNKNOWN("unknown", 1), RESULT("result", 2), DOOR("door", 3);
    companion object { fun of(s: String?) = entries.firstOrNull { it.json == s } }
}

/**
 * One agenda item: [urgency] 3 call now, 2 time-sensitive, 1 worth asking, 0 for information.
 * [params] follow the web's convention: fact (a fact ID), date (ISO), settles (a ranking key), count.
 */
data class AgendaContribution(
    val id: String,
    val kind: AgendaKind,
    val urgency: Int,
    val messageKey: String,
    val params: Map<String, JsonPrimitive>,
    val sourceRef: String,
)

/** What a contributor may read. */
data class AgendaContext(val state: PatientState, val insights: PatientInsights?, val today: String)

/**
 * INTEGRATION POINT: other features' agenda items (Daily Pulse symptoms, Results flagged for
 * questions) register a contributor here, exactly like the web's agendaContributors.ts.
 */
typealias AgendaContributor = (AgendaContext) -> List<AgendaContribution>

object AgendaContributors {
    /** Contributors that need no services. Results needs its glossary, so the app wires it in. */
    val all: List<AgendaContributor> get() = listOf(dailyPulseAgenda)
}

fun settlesOf(c: AgendaContribution): Double = c.params["settles"]?.takeIf { !it.isString }?.doubleOrNull ?: 0.0

/** The agenda order: urgency, then trials settled, then kind, then ID (code units). */
fun rankAgenda(items: List<AgendaContribution>, max: Int = 20): List<AgendaContribution> {
    val best = LinkedHashMap<String, AgendaContribution>()
    for (c in items) {
        if (c.urgency !in 0..3 || c.id.isEmpty()) continue
        val prev = best[c.id]
        if (prev == null || c.urgency > prev.urgency) best[c.id] = c
    }
    return best.values.sortedWith(
        compareByDescending<AgendaContribution> { it.urgency }
            .thenByDescending { settlesOf(it) }
            .thenBy { it.kind.order }
            .thenBy { it.id },
    ).take(max)
}

// ---------- visits ----------

data class Visit(
    val id: String,
    val date: String,
    val time: String? = null,
    val clinician: String = "",
    val place: String = "",
    val createdAt: String,
    val notifiedAt: String? = null,
)

data class VisitInput(val date: String, val time: String? = null, val clinician: String = "", val place: String = "")

enum class VisitError { DATE_INVALID, TIME_INVALID, TOO_LONG }

data class PlannedMedication(val drug: String, val therapyClass: String, val status: String, val quote: String, val startOn: String? = null)

data class AfterVisitRecord(
    val id: String,
    val at: String,
    val visitId: String?,
    val method: String,
    val facts: Int,
    val medications: List<PlannedMedication>,
    val procedures: List<Pair<String, String>>,
    val nextVisit: String?,
)

data class DoorAlertTrial(val nctId: String, val title: String, val distanceKm: Double?)

data class DoorAlert(
    val therapyClass: String,
    val drug: String,
    val closes: List<DoorAlertTrial>,
    val before: Int,
    val createdAt: String,
    val expiresOn: String,
    val dismissedAt: String? = null,
)

data class VisitLoopState(
    val visits: List<Visit> = emptyList(),
    val afterVisits: List<AfterVisitRecord> = emptyList(),
    val alerts: List<DoorAlert> = emptyList(),
)

const val MAX_VISITS = 20
const val DOOR_ALERT_DAYS = 14L
const val MORNING_HOUR = 7

private fun isIsoDate(s: String) = Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(s) && runCatching { LocalDate.parse(s) }.isSuccess

fun addIsoDays(date: String, days: Long): String = LocalDate.parse(date).plusDays(days).toString()

fun validateVisit(input: VisitInput): Pair<VisitInput?, VisitError?> {
    val date = input.date.trim()
    if (!isIsoDate(date)) return null to VisitError.DATE_INVALID
    val time = input.time?.trim().orEmpty()
    if (time.isNotEmpty() && !Regex("^([01]\\d|2[0-3]):[0-5]\\d$").matches(time)) return null to VisitError.TIME_INVALID
    val clinician = input.clinician.replace(Regex("\\s+"), " ").trim()
    val place = input.place.replace(Regex("\\s+"), " ").trim()
    if (clinician.length > 120 || place.length > 120) return null to VisitError.TOO_LONG
    return VisitInput(date, time.ifEmpty { null }, clinician, place) to null
}

private fun sortVisits(v: List<Visit>) = v.sortedWith(compareBy({ it.date }, { it.time ?: "" }, { it.id }))

fun addVisit(s: VisitLoopState, input: VisitInput, id: String, at: String): Pair<VisitLoopState, VisitError?> {
    val (v, err) = validateVisit(input)
    if (v == null) return s to err
    if (s.visits.size >= MAX_VISITS) return s to VisitError.TOO_LONG
    return s.copy(visits = sortVisits(s.visits + Visit(id, v.date, v.time, v.clinician, v.place, at))) to null
}

fun editVisit(s: VisitLoopState, id: String, input: VisitInput): Pair<VisitLoopState, VisitError?> {
    val (v, err) = validateVisit(input)
    if (v == null) return s to err
    return s.copy(visits = sortVisits(s.visits.map { x ->
        if (x.id != id) x else x.copy(date = v.date, time = v.time, clinician = v.clinician, place = v.place, notifiedAt = x.notifiedAt.takeIf { x.date == v.date })
    })) to null
}

fun deleteVisit(s: VisitLoopState, id: String) = s.copy(visits = s.visits.filter { it.id != id })
fun upcomingVisits(s: VisitLoopState, today: String) = sortVisits(s.visits.filter { it.date >= today })
fun nextVisit(s: VisitLoopState, today: String) = upcomingVisits(s, today).firstOrNull()
fun dueVisitReminders(s: VisitLoopState, today: String, hour: Int) =
    if (hour < MORNING_HOUR) emptyList() else s.visits.filter { it.date == today && it.notifiedAt == null }
fun markVisitsNotified(s: VisitLoopState, ids: List<String>, at: String) =
    s.copy(visits = s.visits.map { if (it.id in ids && it.notifiedAt == null) it.copy(notifiedAt = at) else it })

/** The reminder's opaque scheduler key: the system's job store never holds the visit or clinic. */
fun visitReminderKey(v: Visit): String = "visit-" + Integer.toHexString("${v.id}|${v.date}".hashCode())

// ---------- proactive Door Check ----------

data class MedicationMention(val text: String, val status: String)
data class ProactiveCheck(val drug: String, val therapyClass: String)

/** Newly planned or started medicines with a known class, once per class, not already alerted. */
fun proactiveDoorChecks(meds: List<MedicationMention>, alerted: List<String>, drugs: DrugTable): List<ProactiveCheck> {
    val out = ArrayList<ProactiveCheck>()
    for (m in meds) {
        if (m.status != "PLANNED" && m.status != "NEW") continue
        val d = drugs.find(m.text) ?: continue
        val cls = d.primaryClass()
        if (cls in alerted || out.any { it.therapyClass == cls }) continue
        out += ProactiveCheck(d.name, cls)
    }
    return out
}

/** The time-boxed alert: until the first dose when it is in the future, else two weeks. Null if nothing closes. */
fun doorAlert(summary: DoorCheckSummary, drug: String, distances: Map<String, Double?>, today: String, at: String, startOn: String? = null): DoorAlert? {
    if (summary.closes.isEmpty()) return null
    val expires = if (startOn != null && isIsoDate(startOn) && startOn > today) startOn else addIsoDays(today, DOOR_ALERT_DAYS)
    return DoorAlert(summary.therapyClass, drug, summary.closes.map { DoorAlertTrial(it.nctId, it.title, distances[it.nctId]) }, summary.before, at, expires)
}

/**
 * How far the nearest trial the alert would close is (km), for the headline ("including one 64 km
 * away"); null when no closing trial has a known distance.
 */
fun nearestClosingKm(a: DoorAlert): Double? = a.closes.mapNotNull { it.distanceKm?.takeIf(Double::isFinite) }.minOrNull()

fun activeAlerts(s: VisitLoopState, today: String) = s.alerts.filter { it.expiresOn >= today && it.dismissedAt == null }
fun withAlerts(s: VisitLoopState, alerts: List<DoorAlert>) =
    s.copy(alerts = (alerts + s.alerts.filter { a -> alerts.none { it.therapyClass == a.therapyClass } }).take(10))
fun dismissAlert(s: VisitLoopState, therapyClass: String, at: String) =
    s.copy(alerts = s.alerts.map { if (it.therapyClass == therapyClass) it.copy(dismissedAt = at) else it })

// ---------- the agenda: Visit Loop's own contributions ----------

const val AGENDA_UNKNOWNS = 5
const val AGENDA_DOORS = 3
const val AGENDA_OPEN = 3

private fun p(vararg kv: Pair<String, Any>): Map<String, JsonPrimitive> = kv.associate { (k, v) ->
    k to when (v) { is Number -> JsonPrimitive(v); else -> JsonPrimitive(v.toString()) }
}

/** [openQuestions]: other unknown facts Needs-a-conversation trials rely on (fact to openIn). */
fun visitContributions(impacts: List<FactImpact>, calendar: List<CalendarEntry>, nearMisses: List<NearMiss>, alerts: List<DoorAlert>, today: String, openQuestions: List<Pair<String, Int>> = emptyList()): List<AgendaContribution> {
    val out = ArrayList<AgendaContribution>()
    for (a in alerts) {
        if (a.expiresOn < today || a.dismissedAt != null) continue
        out += AgendaContribution("door:alert:${a.therapyClass}", AgendaKind.DOOR, 2, "visitLoop.agenda.doorAlert", p("drug" to a.drug, "count" to a.closes.size), "doorCheck/${a.therapyClass}")
    }
    for (i in impacts.take(AGENDA_UNKNOWNS))
        out += AgendaContribution("unknown:${i.fact}", AgendaKind.UNKNOWN, 1, "visitLoop.agenda.unknown", p("fact" to i.fact, "settles" to i.settles), "oneFactAway/${i.fact}")
    val asked = impacts.take(AGENDA_UNKNOWNS).map { it.fact }.toSet()
    for ((fact, openIn) in openQuestions.filter { it.first !in asked }.take(AGENDA_OPEN))
        out += AgendaContribution("unknown:$fact", AgendaKind.UNKNOWN, 1, "visitLoop.agenda.openIn", p("fact" to fact, "count" to openIn), "openQuestion/$fact")
    val dated = HashSet<String>()
    for (c in calendar.take(AGENDA_DOORS)) {
        dated += c.nctId
        out += AgendaContribution("door:calendar:${c.nctId}", AgendaKind.DOOR, 0, "visitLoop.agenda.calendar", p("nctId" to c.nctId, "date" to c.date), "calendar/${c.nctId}")
    }
    for (n in nearMisses.filter { it.nctId !in dated }.take(AGENDA_DOORS)) {
        val key = if (n.reason == NearMissReason.RESCREENED) "visitLoop.agenda.nearRetest" else "visitLoop.agenda.nearTime"
        out += AgendaContribution("door:near:${n.nctId}", AgendaKind.DOOR, 0, key, p("nctId" to n.nctId, "fact" to (n.facts.firstOrNull() ?: "")), "nearMiss/${n.nctId}/${n.criterion}")
    }
    return out
}

fun buildAgenda(impacts: List<FactImpact>, calendar: List<CalendarEntry>, nearMisses: List<NearMiss>, alerts: List<DoorAlert>, today: String, extra: List<AgendaContribution> = emptyList(), openQuestions: List<Pair<String, Int>> = emptyList()) =
    rankAgenda(visitContributions(impacts, calendar, nearMisses, alerts, today, openQuestions) + extra)

data class RescreenSummary(val rescreened: Int, val nowPossible: Int)

fun rescreenSummary(before: Map<String, Group>, after: ScreeningResults, rescreened: Int) =
    RescreenSummary(rescreened, after.trials.count { it.group == Group.POSSIBLE_MATCH && before[it.nctId] != Group.POSSIBLE_MATCH })

// ---------- JSON: the web's shape (PatientState.visitLoop), and the brief's agenda ----------

object VisitLoopJson {
    private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.int(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
    private fun JsonObject.arr(k: String) = (this[k] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }

    fun encode(s: VisitLoopState): JsonObject = buildJsonObject {
        put("v", 1)
        put("visits", JsonArray(s.visits.map { v ->
            buildJsonObject {
                put("id", v.id); put("date", v.date); v.time?.let { put("time", it) }
                put("clinician", v.clinician); put("place", v.place); put("createdAt", v.createdAt)
                v.notifiedAt?.let { put("notifiedAt", it) }
            }
        }))
        put("afterVisits", JsonArray(s.afterVisits.map { r ->
            buildJsonObject {
                put("id", r.id); put("at", r.at); r.visitId?.let { put("visitId", it) }; put("method", r.method); put("facts", r.facts)
                put("medications", JsonArray(r.medications.map { m ->
                    buildJsonObject { put("drug", m.drug); put("therapyClass", m.therapyClass); put("status", m.status); put("quote", m.quote); m.startOn?.let { put("startOn", it) } }
                }))
                put("procedures", JsonArray(r.procedures.map { (k, q) -> buildJsonObject { put("kind", k); put("quote", q) } }))
                r.nextVisit?.let { put("nextVisit", it) }
            }
        }))
        put("alerts", JsonArray(s.alerts.map { a ->
            buildJsonObject {
                put("therapyClass", a.therapyClass); put("drug", a.drug); put("before", a.before); put("createdAt", a.createdAt); put("expiresOn", a.expiresOn)
                a.dismissedAt?.let { put("dismissedAt", it) }
                put("closes", JsonArray(a.closes.map { c ->
                    buildJsonObject { put("nctId", c.nctId); put("title", c.title); put("distanceKm", c.distanceKm?.let(::JsonPrimitive) ?: JsonNull) }
                }))
            }
        }))
    }

    fun decode(raw: JsonElement?): VisitLoopState {
        val o = raw as? JsonObject ?: return VisitLoopState()
        if (o.int("v") != 1) return VisitLoopState()
        return runCatching {
            VisitLoopState(
                visits = o.arr("visits").mapNotNull { v ->
                    Visit(v.str("id") ?: return@mapNotNull null, v.str("date") ?: return@mapNotNull null, v.str("time"), v.str("clinician") ?: "", v.str("place") ?: "", v.str("createdAt") ?: "", v.str("notifiedAt"))
                },
                afterVisits = o.arr("afterVisits").mapNotNull { r ->
                    AfterVisitRecord(
                        r.str("id") ?: return@mapNotNull null, r.str("at") ?: "", r.str("visitId"), r.str("method") ?: "TEXT", r.int("facts") ?: 0,
                        r.arr("medications").mapNotNull { m -> PlannedMedication(m.str("drug") ?: return@mapNotNull null, m.str("therapyClass") ?: "", m.str("status") ?: "PLANNED", m.str("quote") ?: "", m.str("startOn")) },
                        r.arr("procedures").map { (it.str("kind") ?: "OTHER") to (it.str("quote") ?: "") },
                        r.str("nextVisit"),
                    )
                },
                alerts = o.arr("alerts").mapNotNull { a ->
                    DoorAlert(
                        a.str("therapyClass") ?: return@mapNotNull null, a.str("drug") ?: "",
                        a.arr("closes").map { c -> DoorAlertTrial(c.str("nctId") ?: "", c.str("title") ?: "", (c["distanceKm"] as? JsonPrimitive)?.doubleOrNull) },
                        a.int("before") ?: 0, a.str("createdAt") ?: "", a.str("expiresOn") ?: "", a.str("dismissedAt"),
                    )
                },
            )
        }.getOrElse { VisitLoopState() }
    }

    fun contribution(c: AgendaContribution, withSource: Boolean = true): JsonObject = buildJsonObject {
        put("id", c.id); put("kind", c.kind.json); put("urgency", c.urgency); put("messageKey", c.messageKey)
        put("params", JsonObject(c.params))
        if (withSource) put("sourceRef", c.sourceRef)
    }

    fun contributionOf(o: JsonObject): AgendaContribution? {
        val kind = AgendaKind.of(o.str("kind")) ?: return null
        val urgency = o.int("urgency")?.takeIf { it in 0..3 } ?: return null
        val key = o.str("messageKey")?.takeIf { Regex("^[A-Za-z][A-Za-z0-9_.]{0,80}$").matches(it) } ?: return null
        val params = (o["params"] as? JsonObject).orEmpty().mapNotNull { (k, v) -> (v as? JsonPrimitive)?.takeIf { it != JsonNull }?.let { k to it } }.toMap()
        return AgendaContribution(o.str("id") ?: return null, kind, urgency, key, params, o.str("sourceRef") ?: "")
    }
}
