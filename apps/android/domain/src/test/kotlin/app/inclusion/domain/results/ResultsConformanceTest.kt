// Runs the Results Before the Call vectors (packages/conformance/results/results.json, generated
// from the web) through the Kotlin diff, trend and door-change code.
package app.inclusion.domain.results

import app.inclusion.domain.engine.ConformanceFiles
import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.ScreenInput
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

object ResultsJson {
    val doc: JsonObject by lazy {
        Json.parseToJsonElement(File(ConformanceFiles.root, "results/results.json").readText()).jsonObject
    }

    private fun JsonObject.s(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.d(k: String): Double? = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull

    fun lab(o: JsonObject) = LabValue(o.s("code")!!, o["value"]!!.jsonPrimitive.double, o.s("unit")!!, o.s("date")!!, o.d("low"), o.d("high"), o.s("ref"))

    fun report(o: JsonObject) =
        NarrativeReport(ReportKind.valueOf(o.s("kind")!!), o.s("code")!!, o.s("title")!!, o.s("date")!!, o.s("text") ?: "", o.s("ref"))

    fun stub(o: JsonObject) = ReportStub(ReportKind.valueOf(o.s("kind")!!), o.s("code")!!, o.s("title")!!, o.s("date")!!)

    // ---------- encoders (absent optional fields omitted, as JSON.stringify does) ----------
    private fun obj(vararg p: Pair<String, JsonElement?>) = JsonObject(linkedMapOf(*p.filter { it.second != null }.map { it.first to it.second!! }.toTypedArray()))
    private fun n(x: Double?) = x?.let { JsonPrimitive(it) }
    private fun t(x: String?) = x?.let { JsonPrimitive(it) }

    fun enc(l: LabValue) = obj("code" to t(l.code), "value" to n(l.value), "unit" to t(l.unit), "date" to t(l.date), "low" to n(l.low), "high" to n(l.high), "ref" to t(l.ref))
    fun enc(r: NarrativeReport) = obj("kind" to t(r.kind.name), "code" to t(r.code), "title" to t(r.title), "date" to t(r.date), "text" to t(r.text), "ref" to t(r.ref))
    fun enc(d: ResultsDiff) = obj(
        "newLabs" to JsonArray(d.newLabs.map(::enc)),
        "backfillLabs" to JsonArray(d.backfillLabs.map(::enc)),
        "newReports" to JsonArray(d.newReports.map(::enc)),
        "backfillReports" to JsonArray(d.backfillReports.map(::enc)),
        "duplicates" to JsonPrimitive(d.duplicates),
    )
    fun enc(tr: Trend): JsonElement = obj(
        "code" to t(tr.code),
        "unit" to t(tr.unit),
        "points" to JsonArray(tr.points.map { obj("date" to t(it.date), "value" to n(it.value), "flag" to t(it.flag.name)) }),
        "range" to (tr.range?.let { obj("low" to n(it.low), "high" to n(it.high)) } ?: JsonNull),
        "change" to (tr.change?.let {
            obj("kind" to t(it.kind.name), "to" to n(it.to), "toDate" to t(it.toDate), "from" to n(it.from), "fromDate" to t(it.fromDate), "delta" to n(it.delta), "range" to t(it.range.name))
        } ?: JsonNull),
    )
    private fun door(d: ResultDoor) = obj("nctId" to t(d.nctId), "from" to t(d.from.name), "to" to t(d.to.name))
    fun enc(c: ResultDoorChanges) = obj(
        "opened" to JsonArray(c.opened.map(::door)),
        "closed" to JsonArray(c.closed.map(::door)),
        "shifted" to JsonArray(c.shifted.map(::door)),
        "rules" to JsonArray(c.rules.map { obj("category" to t(it.category.name), "nowPass" to JsonArray(it.nowPass.map(::JsonPrimitive)), "nowFail" to JsonArray(it.nowFail.map(::JsonPrimitive))) }),
    )
}

/** Equal as JSON trees; numbers compare by value (98 == 98.0), key order is ignored. */
fun assertJsonEquals(expected: JsonElement, actual: JsonElement, path: String = "$") {
    when (expected) {
        is JsonObject -> {
            val a = actual as? JsonObject ?: fail("$path: expected object, got $actual")
            assertEquals(expected.keys, a.keys, "$path keys")
            for ((k, v) in expected) assertJsonEquals(v, a.getValue(k), "$path.$k")
        }
        is JsonArray -> {
            val a = actual as? JsonArray ?: fail("$path: expected array, got $actual")
            assertEquals(expected.size, a.size, "$path size: $a")
            expected.forEachIndexed { i, v -> assertJsonEquals(v, a[i], "$path[$i]") }
        }
        is JsonNull -> assertTrue(actual is JsonNull, "$path: expected null, got $actual")
        is JsonPrimitive -> {
            val a = actual as? JsonPrimitive ?: fail("$path: expected $expected, got $actual")
            if (!expected.isString && expected.doubleOrNull != null) assertEquals(expected.double, a.doubleOrNull, path)
            else assertEquals(expected.content, a.content, path)
        }
    }
}

class ResultsConformanceTest {
    private val doc = ResultsJson.doc

    @Test
    fun diff() {
        val cases = doc.getValue("diff").jsonArray
        assertTrue(cases.isNotEmpty())
        for (c in cases.map { it.jsonObject }) {
            val held = c.getValue("held").jsonObject
            val inc = c.getValue("incoming").jsonObject
            val out = diffResults(
                HeldResults(
                    held.getValue("labs").jsonArray.map { ResultsJson.lab(it.jsonObject) },
                    held.getValue("reports").jsonArray.map { ResultsJson.stub(it.jsonObject) },
                    held.getValue("refs").jsonArray.map { it.jsonPrimitive.content },
                ),
                inc.getValue("labs").jsonArray.map { ResultsJson.lab(it.jsonObject) },
                inc.getValue("reports").jsonArray.map { ResultsJson.report(it.jsonObject) },
            )
            assertJsonEquals(c.getValue("expect"), ResultsJson.enc(out), c.getValue("id").jsonPrimitive.content)
        }
    }

    @Test
    fun trend() {
        for (c in doc.getValue("trend").jsonArray.map { it.jsonObject }) {
            val out = trendOf(c.getValue("history").jsonArray.map { ResultsJson.lab(it.jsonObject) }, c.getValue("code").jsonPrimitive.content)
            assertJsonEquals(c.getValue("expect"), ResultsJson.enc(out), c.getValue("id").jsonPrimitive.content)
        }
    }

    @Test
    fun doors() {
        for (c in doc.getValue("doors").jsonArray.map { it.jsonObject }) {
            val persona = ConformanceFiles.personaFacts(c.getValue("persona").jsonPrimitive.content)
            val before = JsonObject(persona + c.getValue("before").jsonObject)
            val after = JsonObject(persona + c.getValue("before").jsonObject + c.getValue("after").jsonObject)
            val input = ScreenInput(
                facts = Decode.facts(before),
                trials = c.getValue("trials").jsonArray.map { ConformanceFiles.fixture(it.jsonPrimitive.content) },
                profile = Decode.profile(c["profile"]),
                verdicts = emptyMap(),
                now = c.getValue("now").jsonPrimitive.content,
            )
            val out = resultDoorChanges(input, Decode.facts(after), c.getValue("changed").jsonArray.map { it.jsonPrimitive.content })
            assertJsonEquals(c.getValue("expect"), ResultsJson.enc(out), c.getValue("id").jsonPrimitive.content)
        }
    }

    @Test
    fun explainerPromptOnlyFromThePublicTable() {
        val p = PublicTestPrompt.of("cea", "fr")!!
        assertTrue("carcinoembryonic antigen (CEA)" in p.text && "French" in p.text && "2039-6" in p.text)
        assertEquals(null, PublicTestPrompt.of("my CEA was 4.1", "en"))
        assertEquals(null, cleanExplanation("**CEA** short"))
        assertEquals("CEA is a protein some cancers make, measured in blood.", cleanExplanation("**CEA** is a protein some cancers make, measured in blood."))
    }
}
