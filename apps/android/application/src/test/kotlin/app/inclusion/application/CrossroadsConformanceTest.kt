// Crossroads on Android: the shared application vectors (packages/conformance/crossroads), generated
// from the web. The table's cells, the template paragraph, the Keep-doors-open brief JSON, the
// on-device summary validator and the Door Check hand-off must match the web exactly.
package app.inclusion.application

import app.inclusion.domain.engine.CrossroadsPathKind
import app.inclusion.domain.engine.Decode
import app.inclusion.domain.engine.LocationProfile
import app.inclusion.domain.engine.ScreenInput
import app.inclusion.domain.engine.crossroads
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals

/** Numbers compare by value (47 == 47.0), as JSON does. */
private fun normalized(e: JsonElement): JsonElement = when (e) {
    is JsonObject -> JsonObject(e.mapValues { normalized(it.value) })
    is JsonArray -> JsonArray(e.map(::normalized))
    is JsonPrimitive -> if (e is JsonNull || e.isString || e.content == "true" || e.content == "false") e else JsonPrimitive(e.content.toDouble())
}

private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun spec(o: JsonObject) = PathSpec(CrossroadsPathKind.valueOf(o.str("kind")!!), o.str("therapyClass"), o.str("nctId"), o.str("label"))

private fun specJson(s: PathSpec) = buildJsonObject {
    put("kind", s.kind.name)
    s.therapyClass?.let { put("therapyClass", it) }
    s.nctId?.let { put("nctId", it) }
    s.label?.let { put("label", it) }
}

class CrossroadsConformanceTest {
    private val doc = Json.parseToJsonElement(Files.text("crossroads/crossroads.json")).jsonObject
    private val setup = doc.getValue("setup").jsonObject
    private val specs = setup.getValue("paths").jsonArray.map { spec(it.jsonObject) }
    private val table: ComparisonTable = run {
        val trials = setup.getValue("trials").jsonArray.map { Decode.program(Json.parseToJsonElement(Files.text("fixtures/${it.jsonPrimitive.content}")).jsonObject) }
        val persona = Json.parseToJsonElement(Files.text("fixtures/personas/${setup.str("persona")}.json")).jsonObject
        val p = setup.getValue("profile").jsonObject
        val input = ScreenInput(
            facts = Decode.facts(persona.getValue("facts").jsonObject),
            trials = trials,
            profile = LocationProfile(p.getValue("lat").jsonPrimitive.double, p.getValue("lon").jsonPrimitive.double, p.getValue("radiusKm").jsonPrimitive.double),
            verdicts = emptyMap(),
            now = setup.str("now")!!,
        )
        val months = setup.getValue("stopAfterMonths").jsonPrimitive.int
        buildTable(crossroads(input, toEnginePaths(specs), months.toDouble()), specs, trials.associateBy { it.nctId })
    }

    @Test
    fun tableCellsMatchTheWeb() {
        assertEquals(doc.getValue("rows").jsonArray.map { it.jsonPrimitive.content }, CellRow.entries.map { it.key })
        val expected = doc.getValue("cells").jsonObject.mapValues { (it.value as? JsonPrimitive)?.takeIf { v -> v.isString }?.content }
        val actual = table.columns.flatMap { c -> CellRow.entries.map { r -> c.cells.getValue(r) } }.associate { it.id to it.value }
        assertEquals(expected, actual)
    }

    @Test
    fun templateMatchesTheWeb() {
        val actual = templateSentences(table).map { s ->
            buildJsonObject {
                put("key", s.key.replace('_', '.'))
                put("letter", s.letter)
                put("params", buildJsonObject { s.params.forEach { (k, v) -> put(k, v) } })
                put("cites", buildJsonArray { s.cites.forEach { add(JsonPrimitive(it)) } })
            }
        }
        assertEquals(normalized(doc.getValue("template")), normalized(JsonArray(actual)))
    }

    @Test
    fun briefJsonMatchesTheWeb() {
        assertEquals(normalized(doc.getValue("brief")), normalized(keepDoorsOpen(table, setup.str("createdAt")!!)))
    }

    @Test
    fun summaryValidatorKeepsWhatTheWebKeeps() {
        assertEquals(doc.getValue("forbiddenWords").jsonArray.map { it.jsonPrimitive.content }, FORBIDDEN_WORDS)
        for (c in doc.getValue("narrative").jsonArray.map { it.jsonObject }) {
            val expected = c.getValue("expect").jsonArray.map { it.jsonObject }.map { s ->
                NarrativeSentence(s.str("text")!!, s.getValue("cites").jsonArray.map { it.jsonPrimitive.content })
            }
            assertEquals(expected, validateNarrative(c.str("reply")!!, table), c.str("id"))
        }
    }

    @Test
    fun doorCheckHandOffMatchesTheWeb() {
        for (c in doc.getValue("seed").jsonArray.map { it.jsonObject }) {
            val raw = c["raw"] as? JsonObject
            val seed = raw?.let { therapySeed(it.str("therapyClass"), it.str("label")) }
            val expect = c.getValue("expect").jsonObject
            val expectedSeed = (expect["seed"] as? JsonObject)?.let { TherapySeed(it.str("therapyClass")!!, it.str("label")!!) }
            assertEquals(expectedSeed, seed, c.str("id"))
            val paths = c.getValue("paths").jsonArray.map { spec(it.jsonObject) }
            val actual = seed?.let { withTherapy(paths, it) } ?: paths
            assertEquals(expect.getValue("paths"), JsonArray(actual.map(::specJson)), c.str("id"))
        }
    }
}
