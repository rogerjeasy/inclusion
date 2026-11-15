package app.inclusion.records

import app.inclusion.domain.engine.FactInput
import app.inclusion.domain.engine.RawValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ForgeTest {
    private fun c(id: String, v: RawValue, date: String, method: FactMethod = FactMethod.DETERMINISTIC) =
        Candidate(id, v, method, FactSource(DocumentKind.LAB_RESULT, date = date))

    @Test
    fun `newest value wins and the older one is a conflict`() {
        val s = forge(emptyMap(), listOf(c("her2_status", V.text("NEGATIVE"), "2024-01-01"), c("her2_status", V.text("LOW"), "2026-01-01")), "t")
        assertEquals(V.text("LOW"), s.getValue("her2_status").value)
        assertEquals(1, s.getValue("her2_status").conflicts.size)
        // A fact with a conflict is not confirmed by "confirm all".
        assertEquals(FactStatus.EXTRACTED, confirmAll(s, "t2").getValue("her2_status").status)
    }

    @Test
    fun `a patient's confirmed value is never overwritten by a record`() {
        val s = setFact(emptyMap(), "ecog", FactInput(V.num(1)), FactMethod.PATIENT, "2026-11-01T00:00:00Z")
        val next = forge(s, listOf(c("ecog", V.num(2), "2026-11-10")), "t")
        assertEquals(V.num(1), next.getValue("ecog").value)
        assertEquals(FactStatus.CONFIRMED, next.getValue("ecog").status)
        assertEquals(1, next.getValue("ecog").conflicts.size)
    }

    @Test
    fun `only confirmed facts reach the engine, set facts merge as a union`() {
        var s = forge(emptyMap(), listOf(
            c("metastatic_sites", V.set(listOf("BONE")), "2026-01-01"),
            c("metastatic_sites", V.set(listOf("LIVER")), "2026-02-01"),
            c("age_years", V.num(47), "2026-01-01"),
        ), "t")
        assertEquals(listOf("BONE", "LIVER"), s.getValue("metastatic_sites").value.members())
        assertTrue(engineFacts(s).isEmpty())
        s = confirmFact(s, "age_years", "t")
        assertEquals(setOf("age_years"), engineFacts(s).keys)
    }

    @Test
    fun `the store round-trips through JSON`() {
        val s = forge(emptyMap(), listOf(c("her2_status", V.text("NEGATIVE"), "2024-01-01"), c("her2_status", V.text("LOW"), "2026-01-01")), "t")
        assertEquals(s, RecordsJson.storeOf(RecordsJson.store(s)))
    }

    @Test
    fun `treatment lines group drugs started together`() {
        val d = DrugEntry("carboplatin", classes = listOf("PLATINUM", "CHEMOTHERAPY"))
        val p = DrugEntry("paclitaxel", classes = listOf("TAXANE", "CHEMOTHERAPY"))
        val t = reconstruct(listOf(
            MedicationCourse(d, "carboplatin", "2025-01-01", "2025-04-01"),
            MedicationCourse(p, "paclitaxel", "2025-01-10", "2025-04-01"),
            MedicationCourse(p, "paclitaxel", "2025-09-01", "2025-12-01"),
        ), metastaticSince = "2024-12-01")
        assertEquals(2, t.metastaticLines)
        assertEquals(1, mergeWithNext(t, 0).metastaticLines)
        assertEquals(3, splitCourse(t, 0, 1).metastaticLines)
        assertEquals(null, reconstruct(t.regimens.flatMap { it.courses }).metastaticLines)
    }
}
