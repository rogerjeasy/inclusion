import InclusionDomain
import Testing
@testable import InclusionRecords

@Suite struct ContradictionTests {
    func c(_ v: JSONValue, _ doc: DocumentKind, _ date: String) -> Candidate {
        Candidate(id: "her2_status", value: v, method: .DETERMINISTIC, source: FactSource(document: doc, date: date))
    }

    @Test func suggestsTheMostRecentBiopsyWhenRecordsDisagree() {
        let store = forge([:], [c("NEGATIVE", .PATHOLOGY_REPORT, "2024-02-01"), c("LOW", .PATHOLOGY_REPORT, "2026-03-14"), c("POSITIVE", .CLINICAL_NOTE, "2026-06-01")], at: "t")
        let f = store["her2_status"]!
        #expect(f.conflicts.count == 2 && f.status == .EXTRACTED)
        #expect(suggestedValue(f).value == "LOW", "the newest pathology report, not the newer note")
        let notes = forge([:], [c("LOW", .CLINICAL_NOTE, "2026-01-01"), c("NEGATIVE", .CLINICAL_NOTE, "2025-01-01")], at: "t")["her2_status"]!
        #expect(suggestedValue(notes).value == "LOW")
    }
}
