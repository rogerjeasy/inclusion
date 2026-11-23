// Hearth on Android: which caregiver changes the owner is asked about (the same rule as the web).
package app.inclusion.application

import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.hearth.CircleRole
import app.inclusion.domain.hearth.DocKind
import app.inclusion.domain.hearth.Envelope
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals

class HearthSuggestionsTest {
    private val keys = CircleKeys("C".repeat(22), 1, CircleRole.owner, "a".repeat(43), "f".repeat(43), "OWNER000000", "s".repeat(86), "Rosa")
    private val owner = HearthMembership(DeviceKey("p".repeat(87), JsonObject(emptyMap()), "q".repeat(86), JsonObject(emptyMap())), "OWNER000000", "Rosa's phone", keys)
    private val ana = MemberInfo("Ana", CircleRole.caregiver, "x".repeat(87), "y".repeat(86))

    private fun view(vararg fields: Pair<String, Envelope.Field>) =
        CircleView(members = mapOf("ANA00000000" to ana), merged = mapOf(DocKind.facts to mapOf(*fields)))

    private fun f(v: FactInput?, at: String, by: String = "ANA00000000") =
        Envelope.Field(v?.let(HearthFacts::json) ?: JsonNull, at, by)

    @Test
    fun `asks about a newer, different value from a caregiver, and a removal`() {
        val ecog2 = FactInput(RawValue.Num(2.0))
        val got = HearthFacts.suggestions(
            owner,
            view("ecog" to f(ecog2, "2026-11-21T10:00:00.000Z"), "her2_status" to f(null, "2026-11-21T10:00:00.000Z")),
            mapOf("ecog" to FactInput(RawValue.Num(1.0)), "her2_status" to FactInput(RawValue.Text("positive"))),
        )
        assertEquals(listOf(FactSuggestion("ecog", ecog2, "Ana", "2026-11-21T10:00:00.000Z"), FactSuggestion("her2_status", null, "Ana", "2026-11-21T10:00:00.000Z")), got.sortedBy { it.id })
    }

    @Test
    fun `stays quiet when the value already matches, when the owner wrote it, or when the owner's is newer`() {
        val ecog = FactInput(RawValue.Num(1.0))
        val facts = mapOf("ecog" to ecog)
        assertEquals(emptyList(), HearthFacts.suggestions(owner, view("ecog" to f(ecog, "2026-11-21T10:00:00.000Z")), facts))
        assertEquals(emptyList(), HearthFacts.suggestions(owner, view("ecog" to f(FactInput(RawValue.Num(3.0)), "2026-11-21T10:00:00.000Z", by = "OWNER000000")), facts))
        val mine = owner.copy(own = mapOf(DocKind.facts to mapOf("ecog" to f(ecog, "2026-11-22T10:00:00.000Z", by = "OWNER000000"))))
        assertEquals(emptyList(), HearthFacts.suggestions(mine, view("ecog" to f(FactInput(RawValue.Num(3.0)), "2026-11-21T10:00:00.000Z")), facts))
        // A caregiver is never asked.
        val cg = owner.copy(keys = keys.copy(role = CircleRole.caregiver))
        assertEquals(emptyList(), HearthFacts.suggestions(cg, view("ecog" to f(FactInput(RawValue.Num(3.0)), "2026-11-21T10:00:00.000Z")), facts))
    }

    @Test
    fun `facts travel in the web's shape`() {
        val f = FactInput(RawValue.Num(2.0), observedAt = "2026-11-01", complete = false, qualifier = null)
        assertEquals("""{"value":2,"observedAt":"2026-11-01"}""", HearthFacts.json(f).toString())
        assertEquals(f, HearthFacts.parse("ecog", HearthFacts.json(f)))
    }
}
