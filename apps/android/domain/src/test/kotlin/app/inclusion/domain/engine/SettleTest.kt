// The soft-question settler, case for case with apps/web/src/domain/engine/settle.test.ts.
package app.inclusion.domain.engine

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class SettleTest {
    private val now = "2026-11-20"
    private val seen = "2026-11-01"

    /** Rosa-like confirmed facts, every lab fresh. */
    private val base: Facts =
        linkedMapOf(
            "age_years" to FactInput(RawValue.of(47)),
            "ecog" to FactInput(RawValue.of(1), observedAt = seen),
            "anc" to FactInput(RawValue.of(2.1), observedAt = seen),
            "platelets" to FactInput(RawValue.of(210), observedAt = seen),
            "hemoglobin" to FactInput(RawValue.of(11.4), observedAt = seen),
            "creatinine_clearance" to FactInput(RawValue.of(88), observedAt = seen),
            "estimated_gfr" to FactInput(RawValue.of(70), observedAt = seen),
            "bilirubin_x_uln" to FactInput(RawValue.of(0.6), observedAt = seen),
            "ast_x_uln" to FactInput(RawValue.of(0.9), observedAt = seen),
            "alt_x_uln" to FactInput(RawValue.of(0.8), observedAt = seen),
            "lvef_percent" to FactInput(RawValue.of(55), observedAt = seen),
        )
    private val allFacts = base.keys.toList()

    private fun withFacts(patch: Map<String, Number>): Facts =
        base + patch.mapValues { (k, v) -> base.getValue(k).copy(value = RawValue.of(v)) }

    private fun settle(q: String, patch: Map<String, Number> = emptyMap(), factIds: List<String> = allFacts) =
        settleSoftQuestion(q, factIds, withFacts(patch), now)

    private val a = Verdict.APPLIES
    private val d = Verdict.DOES_NOT_APPLY

    private fun byEcog(q: String, grades: List<Int> = listOf(0, 1, 2, 3, 4)) = grades.map { settle(q, mapOf("ecog" to it)) }

    // ---------- The ECOG regression ----------

    private val regression =
        "The patient has an ECOG performance status of 0-2, or a Lansky or Karnofsky performance status of at least 50%."

    @Test
    fun settlesTheRegressionAsAppliesFromEcog1() = assertEquals(a, settleSoftQuestion(regression, listOf("ecog"), base, now))

    @Test
    fun leavesTheRegressionToTheModelWhenEcogFails() = assertNull(settle(regression, mapOf("ecog" to 3)))

    @Test
    fun neverReadsAMissingStaleOrUnlistedFact() {
        assertNull(settleSoftQuestion(regression, listOf("ecog"), base - "ecog", now))
        val stale = base + ("ecog" to FactInput(RawValue.of(1), observedAt = "2026-01-01"))
        assertNull(settleSoftQuestion(regression, listOf("ecog"), stale, now))
        assertNull(settleSoftQuestion(regression, listOf("age_years"), base, now))
        assertNull(settleSoftQuestion(regression, listOf("ecog"), base, "not a date"))
    }

    // ---------- ECOG and Karnofsky ----------

    @Test
    fun ecog() {
        val cases =
            listOf(
                "The patient has an ECOG performance status of 0-1." to listOf(a, a, d, d, d),
                "The patient has an ECOG performance status of 0 to 2." to listOf(a, a, a, d, d),
                "The patient has an ECOG performance status of 0 or 1." to listOf(a, a, d, d, d),
                "The patient has an ECOG performance status of 0, 1, or 2." to listOf(a, a, a, d, d),
                "The patient has an ECOG performance status ≤ 1." to listOf(a, a, d, d, d),
                "The patient has an ECOG performance status of 2 or less." to listOf(a, a, a, d, d),
                "The patient's ECOG performance status is 0 or 1." to listOf(a, a, d, d, d),
                "ECOG performance status of 0-2." to listOf(a, a, a, d, d),
                "The patient has an ECOG/WHO performance status of 0 or 1." to listOf(a, a, d, d, d),
                "The patient has an ECOG performance status of 2." to listOf(d, d, a, d, d),
            )
        for ((q, expected) in cases) assertEquals(expected, byEcog(q), q)
    }

    @Test
    fun karnofskyReadFromEcog() {
        val cases =
            listOf(
                "The patient has a Karnofsky performance status of at least 70." to listOf(a, a, null, d, d),
                "The patient has a Karnofsky Performance Status (KPS) of 60 or higher." to listOf(a, a, null, d, d),
                "The patient has a Karnofsky performance status of 80% or greater." to listOf(a, null, d, d, d),
                "The patient has a KPS >= 50%." to listOf(a, a, a, null, d),
                "The patient has a Karnofsky Performance Status >= 70% or ECOG performance status of 0-2." to listOf(a, a, a, d, d),
                "The patient has an ECOG performance status of 0, 1, or 2, or a Karnofsky performance status above 60." to
                    listOf(a, a, a, d, d),
                "The patient has a Lansky performance status of at least 50%." to listOf<Verdict?>(null, null, null, null, null),
            )
        for ((q, expected) in cases) assertEquals(expected, byEcog(q), q)
    }

    // ---------- Either-or ----------

    @Test
    fun aSatisfiedSideSettlesTheSentence() {
        val q =
            "The patient has an ECOG performance status of 0 or 1, or ECOG 2 considered upon discussion with the Sponsor Medical Monitor."
        assertEquals(listOf(a, a, null, null), byEcog(q, listOf(0, 1, 2, 3)))
    }

    @Test
    fun readsParenthesizedOrAsTheOtherSide() {
        val q = "The patient has AST and ALT <= 3 x ULN (or <= 5 x ULN if liver metastases are present)."
        assertEquals(a, settle(q))
        assertNull(settle(q, mapOf("ast_x_uln" to 4)))
        assertNull(settle(q, mapOf("ast_x_uln" to 6)))
    }

    @Test
    fun readsTrailingOrClauses() {
        assertEquals(a, settle("The patient has AST <= 1.5 x ULN, or <= 3 x ULN if liver metastases are present."))
        val gilbert = "The patient has serum bilirubin <= 1.5 x ULN, or has confirmed Gilbert's syndrome."
        assertEquals(a, settle(gilbert))
        assertNull(settle(gilbert, mapOf("bilirubin_x_uln" to 2)))
    }

    @Test
    fun settlesAReadableSecondSideAfterAnUnreadableFirstSide() {
        val q = "The patient has serum creatinine <= 1.5 x ULN or creatinine clearance >= 60 mL/min."
        assertEquals(a, settle(q))
        assertNull(settle(q, mapOf("creatinine_clearance" to 50)))
    }

    @Test
    fun neverSplitsAValueList() {
        val q = "The patient has an ECOG performance status of 0 or 1 with no deterioration over the previous 2 weeks."
        assertEquals(listOf<Verdict?>(null, null, null), byEcog(q, listOf(0, 1, 3)))
    }

    @Test
    fun refusesASideThatMayBeStricterOrScopeOverTheSentence() {
        assertNull(settle("The patient has an ECOG performance status of 0 to 2 (or meets the arm-specific modification)."))
        assertNull(settle("The patient is at least 18 years old (or at least 20 where required locally)."))
        assertNull(settle("The patient has an ECOG performance status of 0-1, or 2 for cohort B, and adequate organ function."))
    }

    // ---------- Labs ----------

    @Test
    fun labs() {
        val cases: List<Triple<String, Map<String, Number>, Verdict?>> =
            listOf(
                Triple("The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.", emptyMap(), a),
                Triple("The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.", mapOf("anc" to 1.5), a),
                Triple("The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.", mapOf("anc" to 1.2), d),
                Triple("The patient has ANC > 1.5 x 10^9/L.", mapOf("anc" to 1.5), d),
                Triple("The patient has ANC ≥ 1.5 × 10⁹/L.", mapOf("anc" to 1.5), a),
                Triple("The patient has a platelet count >= 100,000/mm3.", emptyMap(), a),
                Triple("The patient has a platelet count >= 100,000/mm3.", mapOf("platelets" to 80), d),
                Triple("The patient has a platelet count >= 100 x 10^3/µL.", mapOf("platelets" to 80), d),
                Triple("The patient has a platelet count >= 75,000 cells/mm3 (75 x 10^9/L).", emptyMap(), a),
                Triple("The patient has a platelet count >= 75,000 cells/mm3 (100 x 10^9/L).", emptyMap(), null),
                Triple("The patient has hemoglobin at least 90 g/L (9.0 g/dL).", emptyMap(), a),
                Triple("The patient has hemoglobin at least 90 g/L (9.0 g/dL).", mapOf("hemoglobin" to 8.5), d),
                Triple("Hemoglobin is >= 9 g/dL.", mapOf("hemoglobin" to 9), a),
                Triple("Both ALT and AST are <= 3 x ULN.", emptyMap(), a),
                Triple("Both ALT and AST are <= 3 x ULN.", mapOf("ast_x_uln" to 4), d),
                Triple("The patient has serum ALT and AST less than or equal to 5.0 times the upper limit of normal (ULN).", emptyMap(), a),
                Triple("The patient's AST and ALT are both <= 2.5 x institutional ULN.", emptyMap(), a),
                Triple("The patient has AST (SGOT) <= 2.5 x ULN and ALT (SGPT) <= 2.5 x ULN.", mapOf("alt_x_uln" to 3), d),
                Triple("The patient has ALT and AST <3 x ULN and total serum bilirubin <1.5 x ULN.", emptyMap(), a),
                Triple("The patient has ALT and AST <3 x ULN and total serum bilirubin <1.5 x ULN.", mapOf("bilirubin_x_uln" to 2), d),
                // "AST or ALT" reads either way, so it is settled only when both agree.
                Triple("AST or ALT is greater than 3 x institutional ULN.", emptyMap(), d),
                Triple("AST or ALT is greater than 3 x institutional ULN.", mapOf("ast_x_uln" to 4), null),
                Triple("AST or ALT is greater than 3 x institutional ULN.", mapOf("ast_x_uln" to 4, "alt_x_uln" to 5), a),
                Triple("The patient's creatinine clearance is greater than 60 mL/min.", emptyMap(), a),
                Triple("The patient's creatinine clearance is greater than 60 mL/min.", mapOf("creatinine_clearance" to 50), d),
                Triple("The patient has an estimated GFR >= 30 mL/min/1.73 m².", emptyMap(), a),
                Triple("The patient has an LVEF of at least 50%.", emptyMap(), a),
                Triple("The patient has a left ventricular ejection fraction (LVEF) < 50%.", emptyMap(), d),
            )
        for ((q, patch, expected) in cases) assertEquals(expected, settle(q, patch), "$q $patch")
    }

    // ---------- Age ----------

    @Test
    fun age() {
        val cases =
            listOf(
                Triple("The patient is at least 18 years old.", 47, a),
                Triple("The patient is at least 18 years old.", 17, d),
                Triple("The patient is 18 years of age or older.", 18, a),
                Triple("The patient is 18 to 65 years old.", 65, a),
                Triple("The patient is 18 to 65 years old.", 70, d),
                Triple("The patient is between 18 and 75 years of age.", 47, a),
                Triple("The patient is younger than 18 years old.", 17, a),
                // Completed years: at 18 the patient may or may not be older than 18.
                Triple("The patient is older than 18 years.", 18, null),
                Triple("The patient is older than 18 years.", 19, a),
                Triple("The patient is older than 18 years.", 17, d),
                Triple("The patient is at least 18 years of age, or 12 to 17 years of age with Safety Review Committee approval.", 47, a),
                Triple("The patient is at least 18 years of age, or 12 to 17 years of age with Safety Review Committee approval.", 10, null),
            )
        for ((q, years, expected) in cases) assertEquals(expected, settle(q, mapOf("age_years" to years)), "$q (age $years)")
    }

    // ---------- Left to the model ----------

    @Test
    fun leavesEverythingElseToTheModel() {
        val open =
            listOf(
                // Qualifiers.
                "The patient has an ANC > 1000/mm^3 (1.0 x 10^9/L) without the support of filgrastim.",
                "The patient has a hemoglobin level > 8.0 g/dL (transfusion allowed).",
                "Hemoglobin is at least 9.0 g/dL without a blood transfusion in the past 7 days.",
                "The patient has a platelet count >= 100 x 10^9/L without platelet transfusion.",
                "The patient has a leukocyte count of at least 3,000/mcL within 14 days of enrollment.",
                "The patient has AST and ALT levels <= 2.5x the institutional upper limit of normal for age.",
                "The patient has an estimated GFR of at least 50 mL/min by the CKD-EPI equation.",
                "The patient has adequate organ function as defined in the protocol.",
                // Conditions.
                "The patient has an ECOG performance status of 0-2 (if age >= 16) or a Lansky score of >= 50% (if age < 16).",
                "If enrolling in the ET Combination arms, the patient has an ECOG performance status of 0 or 1.",
                "The patient has an ECOG Performance Status of 0 to 1 for Part A, or 0 to 2 for Parts B and C.",
                "The patient is aged >= 18 years (>= 20 years in Japan, >= 19 years in South Korea).",
                // Units that do not map exactly, or measures the catalog does not hold.
                "The patient has total bilirubin <= 2.0 mg/dL.",
                "The patient has hemoglobin >= 5.6 mmol/L.",
                "Creatinine clearance is > 50 mL/min/1.73 m2.",
                "The patient has an estimated glomerular filtration rate (eGFR) >= 30 mL/min.",
                "The patient has a white blood cell (WBC) count >= 2500/mm^3.",
                "The patient has a platelet count >= 100,000.",
                "The patient has a creatinine clearance or estimated GFR of at least 60 mL/min.",
                // Conjunctions with something no template reads.
                "The patient has an ECOG performance status of 0 or 1 and a life expectancy of at least 12 weeks.",
                // Negations, and sentences that only look numeric.
                "The patient does not have an ECOG performance status of 3 or 4.",
                "The patient is a woman aged 18 years or older.",
                "The patient was between 40 and 85 years old at diagnosis.",
                "The patient weighs at least 35 kg (about 77 lbs).",
                "The patient has had cancer for at least 5 years.",
                "Does the patient have adequate cardiac function (LVEF of 50% or more)?",
            )
        for (q in open) {
            for (grade in listOf(0, 1, 3)) assertNull(settle(q, mapOf("ecog" to grade)), "$q (ecog $grade)")
        }
    }

    // ---------- settleQuestions / settleVerdicts ----------

    private val program = ConformanceFiles.fixture("NCT99000001.json")

    private fun soft(qhash: String, question: String, facts: List<String>) =
        SoftQuestion(qhash, CriterionKind.INCLUSION, true, question, question, question, facts, qhash)

    private fun trial(nctId: String, qs: List<SoftQuestion>) = program.copy(nctId = nctId, hard = emptyList(), soft = qs)

    private val ecogQuestion = "The patient has an ECOG performance status of 0 or 1."

    @Test
    fun fillsMissingOrUnknownVerdictsAndNeverReplacesARealAnswer() {
        val trials =
            listOf(
                trial("NCT1", listOf(soft("q-ecog", ecogQuestion, listOf("ecog")), soft("q-open", "The patient has ILD.", listOf("conditions")))),
                trial("NCT2", listOf(soft("q-cached", ecogQuestion, listOf("ecog")), soft("q-unknown", ecogQuestion, listOf("ecog")))),
            )
        val cached = mapOf("q-cached" to Verdict.DOES_NOT_APPLY, "q-unknown" to Verdict.UNKNOWN)
        assertEquals(
            mapOf("q-ecog" to a, "q-cached" to d, "q-unknown" to a),
            settleVerdicts(trials, base, cached, now),
        )
        assertEquals(mapOf("q-ecog" to a, "q-unknown" to a), settleQuestions(trials, base, cached, now))
    }

    @Test
    fun readsTheUnionOfTheFactsEveryTrialListsForASharedQuestion() {
        val trials = listOf(trial("NCT1", listOf(soft("q", ecogQuestion, emptyList()))), trial("NCT2", listOf(soft("q", ecogQuestion, listOf("ecog")))))
        assertEquals(mapOf("q" to a), settleQuestions(trials, base, emptyMap(), now))
        assertEquals(emptyMap(), settleQuestions(trials.take(1), base, emptyMap(), now))
    }
}
