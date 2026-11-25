// Daily Pulse conformance (packages/conformance/triage): the same vectors as the web and iOS.
package app.inclusion.domain.pulse

import app.inclusion.domain.engine.ConformanceFiles
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class PulseConformanceTest {
    private val root = ConformanceFiles.root
    private val program = assertNotNull(TriageProgramJson.parse(Json.parseToJsonElement(File(root, "records/triage-program-1.json").readText())))

    private fun vectors(): List<JsonObject> =
        File(root, "triage").listFiles { f -> f.name.endsWith(".json") }.orEmpty().sortedBy { it.name }
            .map { Json.parseToJsonElement(it.readText()).jsonObject }

    private fun checkins(v: JsonObject): List<CheckIn> = v.getValue("checkins").jsonArray.map { e ->
        val c = e.jsonObject
        val date = c.getValue("date").jsonPrimitive.content
        CheckIn(
            date = date,
            at = "${date}T12:00:00.000Z",
            ratings = c.getValue("ratings").jsonObject.mapValues { (_, r) -> r.jsonObject.mapValues { it.value.jsonPrimitive.int } },
            temperatureC = (c["temperatureC"] as? JsonPrimitive)?.double,
            weightKg = (c["weightKg"] as? JsonPrimitive)?.double,
        )
    }

    @Test
    fun `every triage vector matches`() {
        val all = vectors()
        assertTrue(all.size >= 10, "triage vectors not found")
        for (v in all) {
            val id = v.getValue("id").jsonPrimitive.content
            val today = v.getValue("today").jsonPrimitive.content
            val ecog = (v["currentEcog"] as? JsonPrimitive)?.int
            val expect = v.getValue("expect").jsonObject
            val cs = checkins(v)
            val result = triage(program, cs, today)
            assertEquals(expect.getValue("level").jsonPrimitive.content, result.level.name, "$id level")
            assertEquals(expect.getValue("rules").jsonArray.map { it.jsonPrimitive.content }, result.fired.map { it.id }, "$id rules")
            assertEquals(expect.getValue("tips").jsonArray.map { it.jsonPrimitive.content }, result.tips.map { it.id }, "$id tips")
            assertEquals(expect.getValue("fatigueStreak").jsonPrimitive.int, fatigueStreak(cs, today), "$id streak")
            assertEquals(
                expect.getValue("drift").jsonArray.map { d -> d.jsonObject.let { Triple(it.getValue("fact").jsonPrimitive.content, it.getValue("value").jsonPrimitive.int, it.getValue("days").jsonPrimitive.int) } },
                driftProposals(cs, today, ecog).map { Triple(it.fact, it.value, it.days) },
                "$id drift",
            )
            assertEquals(
                expect.getValue("agenda").jsonArray.map { a -> a.jsonObject.let { listOf(it.getValue("id").jsonPrimitive.content, it.getValue("kind").jsonPrimitive.content, it.getValue("urgency").jsonPrimitive.int.toString(), it.getValue("messageKey").jsonPrimitive.content) } },
                pulseAgendaItems(cs, today).map { listOf(it.id, it.kind, it.urgency.toString(), it.messageKey) },
                "$id agenda",
            )
            val story = symptomStory(cs, today)
            val s = expect.getValue("story").jsonObject
            assertEquals(s.getValue("logged").jsonPrimitive.int, story.logged, "$id logged")
            assertEquals(s.getValue("feverDays").jsonPrimitive.int, story.temperature.feverDays, "$id feverDays")
            assertEquals((s["maxTemperature"] as? JsonPrimitive)?.takeIf { it != JsonNull }?.double, story.temperature.max, "$id max")
            assertEquals(s.getValue("symptoms").jsonArray.map { it.jsonPrimitive.content }, story.symptoms.map { it.symptom }, "$id story symptoms")
            (expect["weight"] as? JsonObject)?.let { w ->
                val got = assertNotNull(weightChange(cs, today), "$id weight")
                assertEquals(listOf(w.getValue("fromKg").jsonPrimitive.double, w.getValue("toKg").jsonPrimitive.double, w.getValue("lossPercent").jsonPrimitive.double), listOf(got.fromKg, got.toKg, got.lossPercent), "$id weight")
            }
            for (pair in (v["pounds"] as? JsonArray).orEmpty()) {
                val (lb, kg) = pair.jsonArray.map { it.jsonPrimitive.double }
                assertEquals(kg, poundsToKg(lb), "$id $lb lb")
            }
            for (pair in (v["fahrenheit"] as? JsonArray).orEmpty()) {
                val (f, c) = pair.jsonArray.map { it.jsonPrimitive.double }
                assertEquals(c, fahrenheitToCelsius(f), "$id $f °F")
            }
        }
    }

    @Test
    fun `an invalid or older bundled program never replaces the shipped one`() {
        assertEquals(program, TriageProgramJson.newest(program, Json.parseToJsonElement("""{"programVersion":"triage-program-1","revision":9,"rules":[],"sources":[]}""")))
        assertEquals(program, TriageProgramJson.newest(program, null))
    }
}
