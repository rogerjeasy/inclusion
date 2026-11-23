package app.inclusion.application

import app.inclusion.domain.pulse.TriageProgramJson
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame

/** The weekly Symptom Story in the brief: the same JSON as the web (packages/conformance/pulse). */
class BriefStoryTest {
    private val program = assertNotNull(TriageProgramJson.parse(Json.parseToJsonElement(Files.text("records/triage-program-1.json"))))
    private val fixture = Json.parseToJsonElement(Files.text("pulse/story-brief-rosa.json")).jsonObject
    private val today = fixture.getValue("today").jsonPrimitive.content

    @Test
    fun `Rosa's demo week has the web's exact JSON shape`() {
        val pulse = PulseJson.encode(samplePulse("rosa", today, program))
        val story = assertNotNull(briefSymptomStory(pulse, today))
        assertEquals(fixture.getValue("symptomStory"), symptomStoryJson(story))
    }

    @Test
    fun `the brief gains the section but never the patient's words`() {
        val pulse = PulseJson.encode(samplePulse("rosa", today, program))
        val brief = withSymptomStory(JsonObject(mapOf("v" to JsonPrimitive(1))), briefSymptomStory(pulse, today))
        assertEquals(fixture.getValue("symptomStory"), brief["symptomStory"])
        assertFalse(brief.toString().contains("can't eat much"))
    }

    @Test
    fun `no check-ins this week means no section`() {
        assertNull(briefSymptomStory(null, today))
        assertNull(briefSymptomStory(PulseJson.encode(samplePulse("rosa", "2026-10-01", program)), today))
        val brief = JsonObject(mapOf("v" to JsonPrimitive(1)))
        assertSame(brief, withSymptomStory(brief, null))
    }
}
