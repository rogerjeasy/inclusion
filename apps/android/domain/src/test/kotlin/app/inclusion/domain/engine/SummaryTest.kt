package app.inclusion.domain.engine

import app.inclusion.domain.generated.FactKind
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SummaryTest {
    private val now = "2026-11-20"

    private fun persona(name: String): Facts = Decode.facts(ConformanceFiles.personaFacts(name))

    /** Every fact known, with the longest values its domain allows: the theoretical maximum. */
    private fun worstCase(): Facts =
        FACTS.values.associate { def ->
            val longest = def.domain.maxByOrNull { it.length } ?: "X"
            val value =
                when (def.kind) {
                    FactKind.SET -> RawValue.strings(def.domain)
                    FactKind.ENUM -> RawValue.of(longest)
                    FactKind.BOOLEAN -> RawValue.of(true)
                    FactKind.DATE -> RawValue.of("1926-11-20")
                    FactKind.INTEGER -> RawValue.of(def.maximum ?: 999.0)
                    FactKind.NUMBER -> RawValue.of((def.maximum ?: 999.0) - 0.1234)
                }
            def.id to
                FactInput(
                    value,
                    observedAt = if (def.maxAgeMonths != null) "2026-09-21" else null,
                    qualifier = def.qualifiers.maxByOrNull { it.length },
                )
        }

    @Test
    fun fitsEveryPersonaInTheBudget() {
        for (name in listOf("rosa", "daniel", "mei")) {
            assertTrue(estimateTokens(summarize(persona(name), now).text) <= SUMMARY_TOKEN_BUDGET, name)
        }
    }

    @Test
    fun keepsTheTheoreticalMaximumUnderTheHardCeiling() {
        assertTrue(estimateTokens(summarize(worstCase(), now).text) <= SUMMARY_TOKEN_CEILING)
    }

    @Test
    fun hasOneLinePerFactInFixedOrder() {
        val s = summarize(emptyMap(), now)
        assertEquals(FACTS.values.map { "F${it.n}" }, s.lines.map { it.label })
        assertEquals(FACTS.keys.toList(), s.lines.map { it.factId })
        assertTrue(s.lines.all { it.unknown && it.text.endsWith("=UNKNOWN") })
        assertEquals(s.lines.joinToString("\n") { it.text }, s.text)
    }

    @Test
    fun neverContainsACalendarDate() {
        val s = summarize(persona("rosa"), now)
        assertFalse(Regex("\\d{4}-\\d{2}-\\d{2}").containsMatchIn(s.text))
        assertTrue("F10 months_since_diagnosis=32" in s.text)
        assertTrue("F30 months_since_last_chemotherapy=1" in s.text)
        assertFalse("diagnosis_date" in s.text)
    }

    @Test
    fun dropsQualifiersOutsideTheClosedListAndIgnoresUnknownFields() {
        val s =
            summarize(
                mapOf(
                    "her2_status" to FactInput(RawValue.of("LOW"), qualifier = "Report by Dr Smith, MRN 12345"),
                    "name" to FactInput(RawValue.of("Rosa Diaz")),
                    "zip" to FactInput(RawValue.of("43210")),
                ),
                now,
            )
        assertTrue("F13 her2_status=LOW\n" in s.text)
        assertFalse(Regex("Smith|Rosa|43210").containsMatchIn(s.text))
    }

    @Test
    fun marksIncompleteListsEmptyConfirmedListsAndLabAge() {
        val s =
            summarize(
                mapOf(
                    "conditions" to FactInput(RawValue.Items(emptyList()), complete = true),
                    "metastatic_sites" to FactInput(RawValue.strings(listOf("BONE"))),
                    "anc" to FactInput(RawValue.of(1.75), observedAt = "2026-09-01"),
                    "ecog" to FactInput(RawValue.of(1), observedAt = "2026-10-20"),
                    "prior_radiation" to FactInput(RawValue.of(false)),
                ),
                now,
            )
        assertTrue("F43 conditions=NONE" in s.text)
        assertTrue("F7 metastatic_sites=BONE (incomplete list)" in s.text)
        assertTrue("F35 anc=1.75 (2 months old)" in s.text)
        assertTrue("F33 ecog=1 (1 month old)" in s.text)
        assertTrue("F31 prior_radiation=NO" in s.text)
    }

    @Test
    fun formatsNumbersIdenticallyOnEveryPlatform() {
        assertEquals("2", formatNumber(2.0))
        assertEquals("54", formatNumber(54.0))
        assertEquals("0", formatNumber(-0.0))
        assertEquals("1.5", formatNumber(1.5))
        assertEquals("0.3", formatNumber(0.1 + 0.2))
        assertEquals("11.4", formatNumber(11.40001))
        assertEquals("1.2346", formatNumber(1.23456))
        assertEquals("1.0313", formatNumber(1.03125)) // an exact binary tie goes to the larger n
        assertEquals("1.001", formatNumber(1.00105)) // toFixed reads the exact binary value, just below the tie
        assertEquals("1.0001", formatNumber(1.00005)) // and here just above it
        assertEquals("-2.5", formatNumber(-2.5))
        assertEquals("0", formatNumber(-0.00001))
        assertEquals("1152921504606847000", formatNumber(Math.pow(2.0, 60.0)))
        assertEquals("1e+21", formatNumber(1e21))
    }

    @Test
    fun estimatesTokensFromUtf8Bytes() {
        assertEquals(0, estimateTokens(""))
        assertEquals(1, estimateTokens("abc"))
        assertEquals(2, estimateTokens("abcd"))
        assertEquals(1, estimateTokens("…")) // 3 bytes
        assertEquals(2, estimateTokens("😀")) // 4 bytes
        assertEquals(1, estimateTokens("\uD800")) // a lone surrogate encodes as U+FFFD
    }
}
