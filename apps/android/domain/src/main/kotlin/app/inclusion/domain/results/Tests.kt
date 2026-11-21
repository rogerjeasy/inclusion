// Results Before the Call: the public table of tests (RBC-01), mirroring
// apps/web/src/domain/results/tests.ts. Public knowledge only: a test's id, its LOINC codes, the
// facts-onc-1 fact it fills and the group its trial rules belong to. Checked by
// packages/conformance/results.
package app.inclusion.domain.results

enum class TestCategory { BLOOD_COUNT, KIDNEY, LIVER, HEART, TUMOR_MARKER, IMAGING, PATHOLOGY }

data class PublicTest(
    val id: String,
    /** A short label used across languages (ANC, CEA, CT). */
    val abbr: String,
    val category: TestCategory,
    val loinc: List<String>,
    /** The facts-onc-1 fact a value of this test fills, when the trial engine reads it. */
    val fact: String? = null,
    /** The test's public English name: the only words about it a cloud model may ever see. */
    val name: String,
)

val PUBLIC_TESTS: List<PublicTest> = listOf(
    PublicTest("anc", "ANC", TestCategory.BLOOD_COUNT, listOf("751-8", "26499-4", "753-4"), "anc", "absolute neutrophil count (ANC)"),
    PublicTest("platelets", "PLT", TestCategory.BLOOD_COUNT, listOf("777-3", "26515-7"), "platelets", "platelet count"),
    PublicTest("hemoglobin", "Hb", TestCategory.BLOOD_COUNT, listOf("718-7"), "hemoglobin", "hemoglobin"),
    PublicTest("wbc", "WBC", TestCategory.BLOOD_COUNT, listOf("6690-2", "26464-8"), null, "white blood cell count (WBC)"),
    PublicTest("creatinine_clearance", "CrCl", TestCategory.KIDNEY, listOf("2164-2", "33558-8"), "creatinine_clearance", "creatinine clearance"),
    PublicTest(
        "egfr_kidney", "eGFR", TestCategory.KIDNEY, listOf("33914-3", "62238-1", "98979-8", "48642-3", "48643-1"),
        "estimated_gfr", "estimated glomerular filtration rate (eGFR)",
    ),
    PublicTest("creatinine", "Cr", TestCategory.KIDNEY, listOf("2160-0"), null, "serum creatinine"),
    PublicTest("bilirubin", "TBil", TestCategory.LIVER, listOf("1975-2"), "bilirubin_x_uln", "total bilirubin"),
    PublicTest("ast", "AST", TestCategory.LIVER, listOf("1920-8"), "ast_x_uln", "aspartate aminotransferase (AST)"),
    PublicTest("alt", "ALT", TestCategory.LIVER, listOf("1742-6"), "alt_x_uln", "alanine aminotransferase (ALT)"),
    PublicTest("lvef", "LVEF", TestCategory.HEART, listOf("10230-1", "18043-0", "8806-2"), "lvef_percent", "left ventricular ejection fraction (LVEF)"),
    PublicTest("cea", "CEA", TestCategory.TUMOR_MARKER, listOf("2039-6"), null, "carcinoembryonic antigen (CEA)"),
    PublicTest("ca153", "CA 15-3", TestCategory.TUMOR_MARKER, listOf("6875-9"), null, "cancer antigen 15-3 (CA 15-3)"),
    PublicTest("ca2729", "CA 27.29", TestCategory.TUMOR_MARKER, listOf("17842-6"), null, "cancer antigen 27.29 (CA 27.29)"),
    PublicTest("ct", "CT", TestCategory.IMAGING, listOf("18748-4", "24627-2"), null, "CT scan"),
    PublicTest("mri", "MRI", TestCategory.IMAGING, listOf("24590-2"), null, "MRI scan"),
    PublicTest("pet", "PET", TestCategory.IMAGING, listOf("44136-0"), null, "PET scan"),
    PublicTest("pathology", "Path", TestCategory.PATHOLOGY, listOf("11526-1", "60567-5", "22637-3", "33717-0"), null, "pathology report"),
)

private val BY_ID = PUBLIC_TESTS.associateBy { it.id }

fun publicTest(id: String): PublicTest? = BY_ID[id]

/** The lab test a LOINC code belongs to (labs only, not report kinds). */
fun testForLoinc(codes: List<String>): PublicTest? =
    PUBLIC_TESTS.firstOrNull { t ->
        t.category != TestCategory.IMAGING && t.category != TestCategory.PATHOLOGY && t.loinc.any { it in codes }
    }

/** The test whose value fills a fact (anc → the ANC test). */
fun testForFact(fact: String): PublicTest? = PUBLIC_TESTS.firstOrNull { it.fact == fact }
