// Results Before the Call: the public table of tests (RBC-01), a port of
// apps/web/src/domain/results/tests.ts. Public knowledge only: a test's id, LOINC codes, the
// facts-onc-1 fact it fills and the group its trial rules belong to. Checked by
// packages/conformance/results.

/// The group a test's trial rules belong to ("4 trials' blood-count rules now pass").
public enum TestCategory: String, Sendable, Codable, CaseIterable {
    case bloodCount = "BLOOD_COUNT"
    case kidney = "KIDNEY"
    case liver = "LIVER"
    case heart = "HEART"
    case tumorMarker = "TUMOR_MARKER"
    case imaging = "IMAGING"
    case pathology = "PATHOLOGY"
}

public struct PublicTest: Sendable, Equatable {
    public let id: String
    public let abbr: String
    public let category: TestCategory
    public let loinc: [String]
    /// The facts-onc-1 fact a value of this test fills, when the trial engine reads it.
    public let fact: String?
    /// The test's public English name: the only words about it a cloud model may ever see.
    public let name: String
}

private func t(
    _ id: String, _ abbr: String, _ category: TestCategory, _ loinc: [String], _ fact: String?, _ name: String
) -> PublicTest {
    PublicTest(id: id, abbr: abbr, category: category, loinc: loinc, fact: fact, name: name)
}

public let publicTests: [PublicTest] = [
    t("anc", "ANC", .bloodCount, ["751-8", "26499-4", "753-4"], "anc", "absolute neutrophil count (ANC)"),
    t("platelets", "PLT", .bloodCount, ["777-3", "26515-7"], "platelets", "platelet count"),
    t("hemoglobin", "Hb", .bloodCount, ["718-7"], "hemoglobin", "hemoglobin"),
    t("wbc", "WBC", .bloodCount, ["6690-2", "26464-8"], nil, "white blood cell count (WBC)"),
    t("creatinine_clearance", "CrCl", .kidney, ["2164-2", "33558-8"], "creatinine_clearance", "creatinine clearance"),
    t(
        "egfr_kidney", "eGFR", .kidney, ["33914-3", "62238-1", "98979-8", "48642-3", "48643-1"], "estimated_gfr",
        "estimated glomerular filtration rate (eGFR)"),
    t("creatinine", "Cr", .kidney, ["2160-0"], nil, "serum creatinine"),
    t("bilirubin", "TBil", .liver, ["1975-2"], "bilirubin_x_uln", "total bilirubin"),
    t("ast", "AST", .liver, ["1920-8"], "ast_x_uln", "aspartate aminotransferase (AST)"),
    t("alt", "ALT", .liver, ["1742-6"], "alt_x_uln", "alanine aminotransferase (ALT)"),
    t(
        "lvef", "LVEF", .heart, ["10230-1", "18043-0", "8806-2"], "lvef_percent",
        "left ventricular ejection fraction (LVEF)"),
    t("cea", "CEA", .tumorMarker, ["2039-6"], nil, "carcinoembryonic antigen (CEA)"),
    t("ca153", "CA 15-3", .tumorMarker, ["6875-9"], nil, "cancer antigen 15-3 (CA 15-3)"),
    t("ca2729", "CA 27.29", .tumorMarker, ["17842-6"], nil, "cancer antigen 27.29 (CA 27.29)"),
    t("ct", "CT", .imaging, ["18748-4", "24627-2"], nil, "CT scan"),
    t("mri", "MRI", .imaging, ["24590-2"], nil, "MRI scan"),
    t("pet", "PET", .imaging, ["44136-0"], nil, "PET scan"),
    t("pathology", "Path", .pathology, ["11526-1", "60567-5", "22637-3", "33717-0"], nil, "pathology report"),
]

public func publicTest(_ id: String) -> PublicTest? { publicTests.first { $0.id == id } }

/// The lab test a LOINC code belongs to (labs only, not report kinds).
public func testForLoinc(_ codes: [String]) -> PublicTest? {
    publicTests.first { t in
        t.category != .imaging && t.category != .pathology && t.loinc.contains(where: codes.contains)
    }
}

/// The test whose value fills a fact (anc → the ANC test).
public func testForFact(_ fact: String) -> PublicTest? { publicTests.first { $0.fact == fact } }
