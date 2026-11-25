// The results inbox in the vault: ResultsVault ↔ JSON (inside the patient state, sealed with it).
// Anything damaged decodes to null, and the inbox starts fresh.
package app.inclusion.application

import app.inclusion.domain.engine.Group
import app.inclusion.domain.results.LabValue
import app.inclusion.domain.results.NarrativeReport
import app.inclusion.domain.results.ReportKind
import app.inclusion.domain.results.ReportStub
import app.inclusion.domain.results.ResultDoor
import app.inclusion.domain.results.ResultDoorChanges
import app.inclusion.domain.results.RuleFlips
import app.inclusion.domain.results.TestCategory
import app.inclusion.records.NarrativeReading
import app.inclusion.records.ReadingMethod
import app.inclusion.records.RecordsJson
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put

object ResultsJson {
    private fun JsonObject.s(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.d(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
    private fun JsonObject.i(k: String) = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
    private fun JsonObject.objs(k: String) = (this[k] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
    private fun JsonObject.strs(k: String) = (this[k] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.content }
    private fun strs(xs: List<String>) = JsonArray(xs.map(::JsonPrimitive))

    private fun lab(l: LabValue) = buildJsonObject {
        put("code", l.code); put("value", l.value); put("unit", l.unit); put("date", l.date)
        l.low?.let { put("low", it) }; l.high?.let { put("high", it) }; l.ref?.let { put("ref", it) }
    }
    private fun labOf(o: JsonObject) = LabValue(o.s("code")!!, o.d("value")!!, o.s("unit") ?: "", o.s("date")!!, o.d("low"), o.d("high"), o.s("ref"))

    private fun stub(r: ReportStub) = buildJsonObject { put("kind", r.kind.name); put("code", r.code); put("title", r.title); put("date", r.date) }
    private fun stubOf(o: JsonObject) = ReportStub(ReportKind.valueOf(o.s("kind")!!), o.s("code")!!, o.s("title") ?: "", o.s("date")!!)

    private fun reading(r: NarrativeReading) = buildJsonObject {
        put("impression", strs(r.impression)); put("comparison", strs(r.comparison)); put("changes", strs(r.changes))
        put("method", r.method.name); put("dropped", r.dropped)
    }
    private fun readingOf(o: JsonObject?) = if (o == null) NarrativeReading() else NarrativeReading(
        o.strs("impression"), o.strs("comparison"), o.strs("changes"),
        runCatching { ReadingMethod.valueOf(o.s("method")!!) }.getOrDefault(ReadingMethod.NONE), o.i("dropped") ?: 0,
    )

    private fun door(d: ResultDoor) = buildJsonObject { put("nctId", d.nctId); put("from", d.from.name); put("to", d.to.name) }
    private fun doorOf(o: JsonObject) = ResultDoor(o.s("nctId")!!, Group.valueOf(o.s("from")!!), Group.valueOf(o.s("to")!!))
    private fun doors(c: ResultDoorChanges) = buildJsonObject {
        put("opened", JsonArray(c.opened.map(::door))); put("closed", JsonArray(c.closed.map(::door))); put("shifted", JsonArray(c.shifted.map(::door)))
        put("rules", JsonArray(c.rules.map { r -> buildJsonObject { put("category", r.category.name); put("nowPass", strs(r.nowPass)); put("nowFail", strs(r.nowFail)) } }))
    }
    private fun doorsOf(o: JsonObject) = ResultDoorChanges(
        o.objs("opened").map(::doorOf), o.objs("closed").map(::doorOf), o.objs("shifted").map(::doorOf),
        o.objs("rules").map { RuleFlips(TestCategory.valueOf(it.s("category")!!), it.strs("nowPass"), it.strs("nowFail")) },
    )

    private fun delivery(d: Delivery) = buildJsonObject {
        put("id", d.id); put("at", d.at); put("source", d.source.name); put("label", d.label)
        put("labs", JsonArray(d.labs.map(::lab)))
        put("reports", JsonArray(d.reports.map { r ->
            buildJsonObject {
                put("kind", r.report.kind.name); put("code", r.report.code); put("title", r.report.title); put("date", r.report.date)
                put("text", r.report.text); r.report.ref?.let { put("ref", it) }; put("reading", reading(r.reading))
            }
        }))
        put("backfill", d.backfill)
        put("candidates", JsonArray(d.candidates.map(RecordsJson::candidate)))
        put("status", d.status.name)
        d.doors?.let { put("doors", doors(it)) }
        d.addedAt?.let { put("addedAt", it) }
        if (d.dropped > 0) put("dropped", d.dropped)
    }
    private fun deliveryOf(o: JsonObject) = Delivery(
        id = o.s("id")!!, at = o.s("at")!!, source = DeliverySource.valueOf(o.s("source")!!), label = o.s("label") ?: "",
        labs = o.objs("labs").map(::labOf),
        reports = o.objs("reports").map { r ->
            ReadReport(NarrativeReport(ReportKind.valueOf(r.s("kind")!!), r.s("code")!!, r.s("title") ?: "", r.s("date")!!, r.s("text") ?: "", r.s("ref")), readingOf(r["reading"] as? JsonObject))
        },
        backfill = o.i("backfill") ?: 0,
        candidates = o.objs("candidates").map(RecordsJson::candidateOf),
        status = DeliveryStatus.valueOf(o.s("status")!!),
        doors = (o["doors"] as? JsonObject)?.let(::doorsOf),
        addedAt = o.s("addedAt"),
        dropped = o.i("dropped") ?: 0,
    )

    fun encode(r: ResultsVault): JsonObject = buildJsonObject {
        put("v", 1)
        r.calm?.let { put("calm", it.name) }
        put("labs", JsonArray(r.labs.map(::lab)))
        put("reports", JsonArray(r.reports.map(::stub)))
        put("deliveries", JsonArray(r.deliveries.map(::delivery)))
        if (r.demoCursor > 0) put("demoCursor", r.demoCursor)
        r.portal?.let { put("portal", it) }
        r.remindAt?.let { put("remindAt", it) }
        r.remindedAt?.let { put("remindedAt", it) }
        r.doorsSeenAt?.let { put("doorsSeenAt", it) }
    }

    fun decode(raw: JsonElement?): ResultsVault? {
        val o = raw as? JsonObject ?: return null
        if (o.i("v") != 1) return null
        return runCatching {
            ResultsVault(
                calm = o.s("calm")?.let { runCatching { CalmMode.valueOf(it) }.getOrNull() },
                labs = o.objs("labs").mapNotNull { runCatching { labOf(it) }.getOrNull() },
                reports = o.objs("reports").mapNotNull { runCatching { stubOf(it) }.getOrNull() },
                deliveries = o.objs("deliveries").mapNotNull { runCatching { deliveryOf(it) }.getOrNull() },
                demoCursor = o.i("demoCursor") ?: 0,
                portal = o["portal"] as? JsonObject,
                remindAt = o.s("remindAt"),
                remindedAt = o.s("remindedAt"),
                doorsSeenAt = o.s("doorsSeenAt"),
            )
        }.getOrNull()
    }
}
