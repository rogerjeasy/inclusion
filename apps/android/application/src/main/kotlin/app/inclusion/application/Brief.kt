// Oncologist Brief and the Round-Trip answers (mirror apps/web/src/application/patient/brief.ts).
// The JSON is identical to the web's, so the clinician viewer at /b/{id} opens a brief made on a
// phone exactly like one made in a browser.
package app.inclusion.application

import app.inclusion.domain.engine.CalendarEntry
import app.inclusion.domain.engine.CriteriaProgram
import app.inclusion.domain.engine.FactImpact
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.CriterionSource
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.ScreeningResults
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind
import app.inclusion.records.FactStatus
import app.inclusion.records.FactStore
import app.inclusion.records.RecordsJson
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put

const val BRIEF_VERSION = 1

data class BriefQuestion(val fact: String, val settles: Int, val openIn: Int? = null)

/**
 * Questions for the care team: facts the records disagree on first (REC-10), then One Fact Away,
 * then facts open criteria rely on.
 */
fun careTeamQuestions(results: ScreeningResults, impacts: List<FactImpact>, known: Set<String>, max: Int = 10, conflicts: List<String> = emptyList()): List<BriefQuestion> {
    val disputed = conflicts.map { f -> BriefQuestion(f, impacts.firstOrNull { it.fact == f }?.settles ?: 0) }
    val out = disputed + impacts.filter { it.fact !in conflicts }.map { BriefQuestion(it.fact, it.settles) }
    val seen = out.map { it.fact }.toMutableSet()
    val counts = LinkedHashMap<String, Int>()
    for (t in results.trials) {
        if (t.group != Group.NEEDS_CONVERSATION) continue
        val facts = t.criteria.filter { it.outcome == Outcome.OPEN }
            .flatMap { it.unknownFacts + if (it.source == CriterionSource.SOFT) it.facts else emptyList() }.toSet()
        for (f in facts) if (f !in known && f !in seen && factDef(f)?.kind != FactKind.SET) counts[f] = (counts[f] ?: 0) + 1
    }
    val rest = counts.entries
        .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { factDef(it.key)?.n ?: 0 })
        .map { BriefQuestion(it.key, 0, it.value) }
    return (out + rest).take(max)
}

fun buildBrief(
    facts: FactStore,
    results: ScreeningResults,
    programs: List<CriteriaProgram>,
    impacts: List<FactImpact>,
    calendar: List<CalendarEntry>,
    doorChecks: List<DoorCheckSummary>,
    createdAt: String,
    bundleVersion: Int?,
    maxTrials: Int = 15,
    /** Crossroads: the Keep-doors-open section, when the patient added it. */
    crossroads: JsonObject? = null,
): JsonObject {
    val byId = programs.associateBy { it.nctId }
    val confirmed = facts.values.filter { it.status == FactStatus.CONFIRMED }.sortedBy { factDef(it.id)?.n ?: 0 }
    val factJson = confirmed.map { f ->
        buildJsonObject {
            put("id", f.id)
            put("value", RecordsJson.raw(f.value))
            put("source", f.source.document.name)
            put("method", f.method.name)
            f.candidate.qualifier?.let { put("qualifier", it) }
            f.candidate.observedAt?.let { put("observedAt", it) }
            f.source.quote?.let { put("quote", it.take(200)) }
        }
    }
    val trials = results.trials.filter { it.group != Group.NOT_A_MATCH }.take(maxTrials).mapNotNull { t ->
        val p = byId[t.nctId] ?: return@mapNotNull null
        val site = t.nearestSite?.let { p.sites.getOrNull(it) }
        val open = (t.openKey + t.openOther).toSet()
        buildJsonObject {
            put("nctId", t.nctId)
            put("title", p.title)
            put("group", t.group.name)
            put("phase", JsonArray(p.phase.map { JsonPrimitive(it.name) }))
            put("distanceKm", t.distanceKm?.let { RecordsJson.raw(RawValue.Num(it)) } ?: JsonNull)
            if (site != null) {
                put("site", buildJsonObject {
                    put("facility", site.facility)
                    put("city", site.city)
                    site.state?.let { put("state", it) }
                    site.contact?.phone?.let { put("phone", it) }
                })
            }
            put("open", JsonArray(t.criteria.filter { it.id in open }.take(6).map { JsonPrimitive(it.span) }))
        }
    }
    val questions = careTeamQuestions(results, impacts, confirmed.map { it.id }.toSet(), conflicts = conflictedFacts(facts)).map { q ->
        buildJsonObject { put("fact", q.fact); put("settles", q.settles); q.openIn?.let { put("openIn", it) } }
    }
    return buildJsonObject {
        put("v", BRIEF_VERSION)
        put("createdAt", createdAt)
        put("facts", JsonArray(factJson))
        put("trials", JsonArray(trials))
        put("questions", JsonArray(questions))
        put("calendar", JsonArray(calendar.take(10).map { buildJsonObject { put("nctId", it.nctId); put("date", it.date) } }))
        put("doorChecks", JsonArray(doorChecks.take(3).map(::doorJson)))
        // REC-10: every value the records hold for a fact they disagree on, newest first.
        put("conflicts", JsonArray(conflictedFacts(facts).mapNotNull { id ->
            val f = facts[id] ?: return@mapNotNull null
            buildJsonObject {
                put("fact", id)
                put("values", JsonArray(conflictValues(f).map { c ->
                    buildJsonObject { put("value", RecordsJson.raw(c.value)); put("source", c.source.document.name); (c.observedAt ?: c.source.date)?.let { put("date", it) } }
                }))
            }
        }))
        put("bundleVersion", bundleVersion?.let(::JsonPrimitive) ?: JsonNull)
        crossroads?.let { put("crossroads", it) }
    }
}

private fun doorJson(d: DoorCheckSummary): JsonObject = buildJsonObject {
    fun items(xs: List<DoorCheckItem>) = JsonArray(xs.map { i ->
        buildJsonObject { put("nctId", i.nctId); put("title", i.title); put("spans", JsonArray(i.spans.map(::JsonPrimitive))) }
    })
    put("label", d.label)
    put("therapyClass", d.therapyClass)
    put("closes", items(d.closes))
    put("opens", items(d.opens))
    put("shifts", d.shifts)
    put("before", d.before)
}

// ---------- Round-Trip answers (CARE-03) ----------

data class CareTeamAnswer(val fact: String, val value: RawValue, val observedAt: String? = null)

data class CareTeamReply(val answers: List<CareTeamAnswer>, val note: String?, val answeredAt: String)

private val ISO_DATE = Regex("""^\d{4}-\d{2}-\d{2}$""")

/** Validates one answer against the fact catalog: an answer that doesn't fit is dropped. */
fun validAnswer(a: JsonElement): CareTeamAnswer? {
    val o = a as? JsonObject ?: return null
    val fact = (o["fact"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return null
    val def = factDef(fact) ?: return null
    val date = (o["observedAt"] as? JsonPrimitive)?.takeIf { it.isString && ISO_DATE.matches(it.content) }?.content
    val v = o["value"] as? JsonPrimitive ?: return null
    val value: RawValue = when (def.kind) {
        FactKind.ENUM -> if (v.isString && v.content in def.domain) RawValue.Text(v.content) else return null
        FactKind.BOOLEAN -> if (!v.isString && (v.content == "true" || v.content == "false")) RawValue.Bool(v.content == "true") else return null
        FactKind.INTEGER, FactKind.NUMBER -> {
            val n = (if (v.isString) null else v.doubleOrNull)?.takeIf { it.isFinite() } ?: return null
            if (def.kind == FactKind.INTEGER && n % 1.0 != 0.0) return null
            if (def.minimum != null && n < def.minimum!!) return null
            if (def.maximum != null && n > def.maximum!!) return null
            RawValue.Num(n)
        }
        FactKind.DATE -> if (v.isString && ISO_DATE.matches(v.content)) RawValue.Text(v.content) else return null
        FactKind.SET -> return null
    }
    return CareTeamAnswer(fact, value, date)
}

fun parseReply(raw: JsonElement): CareTeamReply? {
    val o = raw as? JsonObject ?: return null
    if ((o["v"] as? JsonPrimitive)?.content != "1") return null
    val answers = (o["answers"] as? JsonArray ?: return null).mapNotNull(::validAnswer).take(40)
    val note = (o["note"] as? JsonPrimitive)?.takeIf { it.isString && it.content.isNotBlank() }?.content?.take(1000)
    val at = (o["answeredAt"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: ""
    return CareTeamReply(answers, note, at)
}
