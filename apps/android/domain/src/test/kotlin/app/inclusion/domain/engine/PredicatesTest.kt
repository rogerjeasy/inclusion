package app.inclusion.domain.engine

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PredicatesTest {
    private val now = CivilDate(2026, 11, 20)

    private fun num(n: Number) = RawValue.of(n)

    private fun leaf(op: String, fact: String, value: RawValue) = Predicate(op, fact, value)

    /** A leaf with a fixed truth value: age_years (or the missing lvef_percent) against a threshold. */
    private fun leaf(t: Truth): Predicate =
        when (t) {
            Truth.UNKNOWN -> leaf("gte", "lvef_percent", num(50))
            Truth.TRUE -> leaf("gte", "age_years", num(18))
            Truth.FALSE -> leaf("gte", "age_years", num(99))
        }

    private val facts: Facts = mapOf("age_years" to FactInput(num(50)))

    private fun and(a: Truth, b: Truth) =
        when {
            a == Truth.FALSE || b == Truth.FALSE -> Truth.FALSE
            a == Truth.UNKNOWN || b == Truth.UNKNOWN -> Truth.UNKNOWN
            else -> Truth.TRUE
        }

    private fun or(a: Truth, b: Truth) =
        when {
            a == Truth.TRUE || b == Truth.TRUE -> Truth.TRUE
            a == Truth.UNKNOWN || b == Truth.UNKNOWN -> Truth.UNKNOWN
            else -> Truth.FALSE
        }

    @Test
    fun composesInKleeneLogic() {
        for (a in Truth.entries) for (b in Truth.entries) {
            val args = listOf(leaf(a), leaf(b))
            assertEquals(and(a, b), evaluate(Predicate("all", args = args), facts, now).truth, "all $a $b")
            assertEquals(or(a, b), evaluate(Predicate("any", args = args), facts, now).truth, "any $a $b")
        }
    }

    @Test
    fun reportsUnknownFactsOnlyWhenTheResultIsUnknown() {
        val decided = evaluate(Predicate("any", args = listOf(leaf(Truth.TRUE), leaf(Truth.UNKNOWN))), facts, now)
        assertEquals(Truth.TRUE, decided.truth)
        assertEquals(emptyList(), decided.unknownFacts)
        assertEquals(listOf("age_years", "lvef_percent"), decided.facts)
        val open = evaluate(Predicate("all", args = listOf(leaf(Truth.TRUE), leaf(Truth.UNKNOWN))), facts, now)
        assertEquals(Truth.UNKNOWN, open.truth)
        assertEquals(listOf("lvef_percent"), open.unknownFacts)
        assertEquals(listOf(UnknownReason.FACT_MISSING), open.reasons)
    }

    @Test
    fun malformedPredicatesFailClosedToUnknown() {
        val known: Facts =
            mapOf(
                "age_years" to FactInput(num(54)),
                "her2_status" to FactInput(RawValue.of("LOW")),
                "diagnosis_date" to FactInput(RawValue.of("2026-01-01")),
            )
        val days1 = RawValue.Fields(mapOf("days" to num(1)))
        val bad =
            listOf(
                leaf("gte", "shoe_size", num(9)),
                leaf("gte", "her2_status", num(1)),
                leaf("eq", "age_years", RawValue.of("54")),
                leaf("in", "her2_status", RawValue.strings(listOf("LOW", "PURPLE"))),
                leaf("in", "her2_status", RawValue.Items(emptyList())),
                leaf("exists", "age_years", RawValue.strings(listOf("X"))),
                leaf("exists", "conditions", RawValue.strings(listOf("NOT_A_CONDITION"))),
                leaf("elapsedAtLeast", "age_years", days1),
                leaf("elapsedAtLeast", "diagnosis_date", RawValue.Fields(mapOf("days" to num(1), "months" to num(1)))),
                leaf("elapsedAtLeast", "diagnosis_date", RawValue.Fields(mapOf("days" to num(1.5)))),
                leaf("withinMonths", "diagnosis_date", num(-1)),
                leaf("between", "age_years", RawValue.Fields(mapOf("min" to num(1)))),
                Predicate("all", args = emptyList()),
                Predicate("not", args = emptyList()),
            )
        for (p in bad) {
            val e = evaluate(p, known, now)
            assertEquals(Truth.UNKNOWN, e.truth, "$p")
            assertTrue(UnknownReason.PREDICATE_INVALID in e.reasons, "$p")
        }
    }

    @Test
    fun comparesNumbersByValueAndNeverAsStrings() {
        val f: Facts = mapOf("age_years" to FactInput(num(54.0)), "ecog" to FactInput(num(1), observedAt = "2026-11-01"))
        assertEquals(Truth.TRUE, evaluate(leaf("eq", "age_years", num(54)), f, now).truth)
        assertEquals(Truth.TRUE, evaluate(leaf("in", "ecog", RawValue.Items(listOf(num(0), num(1.0)))), f, now).truth)
        assertEquals(Truth.UNKNOWN, evaluate(leaf("eq", "age_years", RawValue.of("54")), f, now).truth)
        // An integer fact must be a whole number.
        val fractional: Facts = mapOf("age_years" to FactInput(num(54.5)))
        assertEquals(listOf(UnknownReason.FACT_INVALID), evaluate(leaf("gte", "age_years", num(18)), fractional, now).reasons)
    }

    @Test
    fun neverFailsACriterionOfAnyFixtureWhenNothingIsKnown() {
        val trials = ConformanceFiles.fixtureNames().map(ConformanceFiles::fixture)
        val results = screen(ScreenInput(emptyMap(), trials, null, emptyMap(), "2026-11-20"))
        for (t in results.trials) assertEquals(emptyList(), t.reasons, t.nctId)
    }

    @Test
    fun neverTurnsACriterionIntoFailWhenAFactIsRemoved() {
        val trials = ConformanceFiles.fixtureNames().map(ConformanceFiles::fixture)
        for (name in listOf("rosa", "daniel", "mei")) {
            val persona = Decode.facts(ConformanceFiles.personaFacts(name))
            val before = screen(ScreenInput(persona, trials, null, emptyMap(), "2026-11-20"))
            val failsBefore = before.trials.associate { it.nctId to it.reasons.toSet() }
            for (fact in persona.keys) {
                val after = screen(ScreenInput(persona - fact, trials, null, emptyMap(), "2026-11-20"))
                for (t in after.trials) {
                    val allowed = failsBefore[t.nctId] ?: continue
                    for (r in t.reasons) assertTrue(r in allowed, "$name ${t.nctId} $r after removing $fact")
                }
            }
        }
    }

    @Test
    fun neverProvesAbsenceOnAnUnconfirmedList() {
        val p = leaf("absent", "conditions", RawValue.strings(listOf("HIV")))
        fun truth(value: List<String>, complete: Boolean) =
            evaluate(p, mapOf("conditions" to FactInput(RawValue.strings(value), complete = complete)), now).truth
        assertEquals(Truth.UNKNOWN, truth(emptyList(), false))
        assertEquals(Truth.TRUE, truth(emptyList(), true))
        assertEquals(Truth.FALSE, truth(listOf("HIV"), false))
    }

    @Test
    fun treatsUndatedFutureAndStaleLabsAsUnknown() {
        val p = leaf("gte", "anc", num(1.5))
        fun evalAt(observedAt: String?) = evaluate(p, mapOf("anc" to FactInput(num(2), observedAt = observedAt)), now)
        assertEquals(listOf(UnknownReason.FACT_UNDATED), evalAt(null).reasons)
        assertEquals(listOf(UnknownReason.FACT_INVALID), evalAt("2026-12-01").reasons)
        assertEquals(listOf(UnknownReason.FACT_STALE), evalAt("2026-08-19").reasons)
        assertEquals(Truth.TRUE, evalAt("2026-08-20").truth)
    }

    @Test
    fun appliesSetImplications() {
        val p = leaf("exists", "prior_therapy_classes", RawValue.strings(listOf("CHEMOTHERAPY")))
        val f = mapOf("prior_therapy_classes" to FactInput(RawValue.strings(listOf("PLATINUM"))))
        assertEquals(Truth.TRUE, evaluate(p, f, now).truth)
        assertTrue(isChemotherapyClass("TAXANE"))
        assertTrue(!isChemotherapyClass("ADC_TOPO1"))
    }
}
