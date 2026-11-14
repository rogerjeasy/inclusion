import Testing
@testable import InclusionDomain

@Suite struct DataClassesTests {
    @Test func deidentifiedSummaryWrapsText() {
        #expect(DeidentifiedSummary("F1 age_years=54").text == "F1 age_years=54")
    }
}
