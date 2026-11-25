package app.inclusion.application

import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.hearth.JudgeRung
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class HearthShareTest {
    @Test
    fun `the shared screening names the rung that answered`() {
        assertEquals(JudgeRung.FAMILY_DEVICE, HearthShare.rungOf(2, 0, 0))
        assertEquals(JudgeRung.CLOUD, HearthShare.rungOf(0, 3, 1))
        assertEquals(JudgeRung.THIS_DEVICE, HearthShare.rungOf(0, 3, 0))
        assertEquals(JudgeRung.RULES_ONLY, HearthShare.rungOf(0, 0, 0))
    }

    @Test
    fun `times go out in the circle's format, with milliseconds`() {
        assertEquals("2026-11-21T10:00:00.000Z", HearthShare.millis("2026-11-21T10:00:00Z"))
        assertEquals("2026-11-21T10:00:00.123Z", HearthShare.millis("2026-11-21T10:00:00.123456Z"))
        assertNull(HearthShare.millis("yesterday"))
    }

    @Test
    fun `a value that is gone is published as a tombstone`() {
        val one = JsonPrimitive("POSSIBLE_MATCH")
        assertEquals(mapOf("NCT2" to one, "NCT1" to null), HearthShare.fields(mapOf("NCT1" to one), mapOf("NCT2" to one)))
    }

    @Test
    fun `Daily Pulse goes out as the level and worst ratings of the last 14 days, never words`() {
        val c = app.inclusion.domain.pulse.CheckIn(
            "2026-11-15", "2026-11-15T09:00:00.000Z", mapOf("mouth_sores" to mapOf("severity" to 3, "frequency" to 2), "fatigue" to mapOf("severity" to 1)),
            temperatureC = 38.4, note = "felt hot last night",
            items = listOf(app.inclusion.domain.pulse.PulseItem("mouth_sores", "severity", 3, "mouth sores")),
            triage = app.inclusion.domain.pulse.StoredTriage(app.inclusion.domain.pulse.TriageLevel.RED, listOf("fever"), 1),
        )
        val old = c.copy(date = "2026-10-20")
        val days = HearthShare.pulseDays(listOf(c, old), "2026-11-15")
        assertEquals(setOf("2026-11-15"), days.keys)
        val text = days.values.single().toString()
        assertEquals("""{"level":"RED","worst":{"fatigue":1,"mouth_sores":3},"temperatureC":38.4}""", text)
        kotlin.test.assertFalse("felt hot" in text || "quote" in text)
    }

    @Test
    fun `a caregiver sends what differs and copies what it lacks`() {
        val one = FactInput(RawValue.Num(1.0))
        val two = FactInput(RawValue.Num(2.0))
        val shared = mapOf("ecog" to one, "age_years" to FactInput(RawValue.Num(60.0)))
        assertEquals(mapOf("ecog" to two), HearthShare.localChanges(mapOf("ecog" to two), shared))
        assertEquals(setOf("ecog", "age_years"), HearthShare.toCopy(mapOf("ecog" to two), shared).keys)
        assertEquals(emptyMap(), HearthShare.toCopy(shared, shared))
    }
}
