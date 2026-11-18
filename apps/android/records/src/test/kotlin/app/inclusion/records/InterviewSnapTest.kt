package app.inclusion.records

import app.inclusion.domain.engine.RawValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class InterviewSnapTest {
    private fun fact(id: String, v: RawValue, status: FactStatus = FactStatus.CONFIRMED) =
        id to ForgedFact(Candidate(id, v, FactMethod.PATIENT, FactSource(DocumentKind.INTAKE)), status, updatedAt = "t")

    @Test
    fun `the interview follows earlier answers`() {
        val none = interviewPlan(emptyMap()).map { it.id }
        assertTrue("her2_status" !in none && "egfr_status" !in none, "markers wait for the cancer type")
        val breast = interviewPlan(mapOf(fact("primary_cancer", RawValue.Text("BREAST")))).map { it.id }
        assertTrue("her2_status" in breast && "egfr_status" !in breast)
        val lung = interviewPlan(mapOf(fact("primary_cancer", RawValue.Text("NSCLC")), fact("sex_at_birth", RawValue.Text("MALE"))))
        assertTrue(lung.any { it.id == "egfr_status" } && lung.none { it.id == "pregnancy_status" })
        assertTrue(lung.first { it.id == "primary_cancer" }.known)
        // Only a confirmed answer steers the plan.
        assertTrue("her2_status" !in interviewPlan(mapOf(fact("primary_cancer", RawValue.Text("BREAST"), FactStatus.EXTRACTED))).map { it.id })
    }

    @Test
    fun `free text is only for closed values, never dates or lists`() {
        assertTrue(acceptsFreeText("her2_status") && acceptsFreeText("ecog") && acceptsFreeText("age_years"))
        assertTrue(!acceptsFreeText("last_systemic_therapy_date") && !acceptsFreeText("prior_therapy_classes"))
    }

    @Test
    fun `the model's reading is validated against the person's own words`() {
        val answer = "My report says HER2 1+ and I had two lines of chemo."
        assertEquals(InterviewReading(RawValue.Text("LOW"), "HER2 1+"), validateInterview("her2_status", """{"value":"low","quote":"HER2 1+"}""", answer))
        assertEquals(RawValue.Num(2.0), validateInterview("prior_lines_metastatic", """{"value":2,"quote":"two lines of chemo"}""", answer)?.value)
        assertNull(validateInterview("prior_lines_metastatic", """{"value":3,"quote":"two lines of chemo"}""", answer), "the number must be in the words")
        assertNull(validateInterview("prior_lines_metastatic", """{"value":"1-2","quote":"two lines"}""", answer), "never coerced from a range")
        assertNull(validateInterview("her2_status", """{"value":"POSITIVE","quote":"HER2 3+"}""", answer), "an invented quote")
        assertNull(validateInterview("her2_status", """{"value":"MAYBE","quote":"HER2 1+"}""", answer), "out of the closed list")
        assertNull(validateInterview("her2_status", """{"value":null,"quote":""}""", answer))
        assertNull(validateInterview("her2_status", "not json", answer))
        assertNull(validateInterview("last_systemic_therapy_date", """{"value":"2026-01-01","quote":"HER2 1+"}""", answer), "dates are form-only")
        assertTrue(interviewPrompt("her2_status", answer).contains("one of"))
    }

    @Test
    fun `a quote is located on the photo, across lines and despite spacing`() {
        val page = OcrPage(800, 1000, listOf(
            OcrLine("Estrogen receptor (ER):", Box(0, 0, 400, 30)),
            OcrLine("positive, 95%", Box(0, 40, 300, 70)),
            OcrLine("HER2 (IHC):  1 +", Box(0, 80, 300, 110)),
        ))
        assertEquals(listOf(Box(0, 80, 300, 110)), locateQuote(page, "HER2 (IHC): 1+"))
        assertEquals(listOf(Box(0, 0, 400, 30), Box(0, 40, 300, 70)), locateQuote(page, "receptor (ER): positive, 95%"))
        assertTrue(locateQuote(page, "PD-L1 50%").isEmpty())
        val c = Candidate("her2_status", RawValue.Text("LOW"), FactMethod.DEVICE_MODEL, FactSource(DocumentKind.REPORT_PHOTO, quote = "HER2 (IHC): 1+"))
        val invented = c.copy(id = "er_status", source = c.source.copy(quote = "ER 10%"))
        assertEquals(listOf("her2_status"), groundOnPage(listOf(c, invented), page).map { it.candidate.id })
        assertTrue(groundOnPage(listOf(c.copy(source = c.source.copy(quote = "+"))), page).isEmpty(), "a quote too short to mean anything")
    }
}
