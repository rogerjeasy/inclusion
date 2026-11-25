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
    fun `a caregiver sends what differs and copies what it lacks`() {
        val one = FactInput(RawValue.Num(1.0))
        val two = FactInput(RawValue.Num(2.0))
        val shared = mapOf("ecog" to one, "age_years" to FactInput(RawValue.Num(60.0)))
        assertEquals(mapOf("ecog" to two), HearthShare.localChanges(mapOf("ecog" to two), shared))
        assertEquals(setOf("ecog", "age_years"), HearthShare.toCopy(mapOf("ecog" to two), shared).keys)
        assertEquals(emptyMap(), HearthShare.toCopy(shared, shared))
    }
}
