// Hearth on Android: the patient's sharing switches (the same rule as the web's sharing.ts). Off
// withdraws what the circle holds of that kind and says so; alerts are never covered.
package app.inclusion.application

import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class HearthSharingTest {
    private val keys = CircleKeys("C".repeat(22), 1, CircleRole.owner, "a".repeat(43), "f".repeat(43), "OWNER000000", "s".repeat(86), "Rosa")
    private val at = "2026-11-21T10:00:00.000Z"
    private fun f(v: kotlinx.serialization.json.JsonElement) = Envelope.Field(v, at, "OWNER000000")
    private val owner = HearthMembership(
        DeviceKey("p".repeat(87), JsonObject(emptyMap()), "q".repeat(86), JsonObject(emptyMap())), "OWNER000000", "Rosa's phone", keys,
        own = mapOf(
            DocKind.facts to mapOf("ecog" to f(buildJsonObject { put("value", 1) }), "age_years" to f(JsonNull)),
            DocKind.results to mapOf("NCT01234567" to f(JsonPrimitive("POSSIBLE_MATCH"))),
            DocKind.screening to mapOf("last" to f(buildJsonObject { put("at", at) })),
            DocKind.pulse to mapOf("2026-11-20" to f(buildJsonObject { put("worst", buildJsonObject {}) })),
            DocKind.alerts to mapOf("a1b2c3d4e5" to f(buildJsonObject { put("kind", "RED_FLAG") })),
        ),
    )

    @Test
    fun `with both switches on (the default) there is nothing to publish`() {
        assertTrue(owner.share && owner.sharePulse)
        assertEquals(emptyList(), HearthShare.sharingWrites(owner))
    }

    @Test
    fun `facts, results and the summary off publish the switch first, then a tombstone per live value, never alerts`() {
        val writes = HearthShare.sharingWrites(owner.copy(share = false))
        assertEquals(
            listOf(
                DocKind.circle to mapOf("shareRecords" to JsonPrimitive(false)),
                DocKind.facts to mapOf("ecog" to null),
                DocKind.results to mapOf("NCT01234567" to null),
                DocKind.screening to mapOf("last" to null),
            ),
            writes,
        )
    }

    @Test
    fun `Daily Pulse off withdraws the days, and back on only the switch goes out`() {
        assertEquals(
            listOf(DocKind.circle to mapOf("sharePulse" to JsonPrimitive(false)), DocKind.pulse to mapOf("2026-11-20" to null)),
            HearthShare.sharingWrites(owner.copy(sharePulse = false)),
        )
        val said = owner.copy(own = owner.own + (DocKind.circle to mapOf("sharePulse" to f(JsonPrimitive(false)))))
        assertEquals(listOf(DocKind.circle to mapOf("sharePulse" to JsonPrimitive(true))), HearthShare.sharingWrites(said))
    }

    @Test
    fun `a caregiver never publishes switches`() {
        val ana = owner.copy(keys = keys.copy(role = CircleRole.caregiver), share = false, sharePulse = false)
        assertEquals(emptyList(), HearthShare.sharingWrites(ana))
    }

    @Test
    fun `a caregiver reads the switches from the circle document, missing means on`() {
        assertEquals(HearthSharing(true, true), HearthShare.sharing(null))
        assertEquals(HearthSharing(false, true), HearthShare.sharing(mapOf("shareRecords" to f(JsonPrimitive(false)))))
        val view = CircleView(merged = mapOf(DocKind.circle to mapOf("sharePulse" to f(JsonPrimitive(false)))))
        assertFalse(HearthShare.shared(view).sharing.pulse)
    }

    @Test
    fun `the switches survive the vault, and a circle saved with only one switch keeps an earlier off for Pulse`() {
        val back = HearthController.decode(HearthController.encode(owner.copy(share = false, sharePulse = true)))
        assertEquals(false to true, back.share to back.sharePulse)
        val old = JsonObject(HearthController.encode(owner).filterKeys { it != "share" && it != "sharePulse" })
        assertEquals(true to true, HearthController.decode(old).let { it.share to it.sharePulse })
        val oldOff = JsonObject(old + ("share" to JsonPrimitive(false)))
        assertEquals(false to false, HearthController.decode(oldOff).let { it.share to it.sharePulse })
    }
}
