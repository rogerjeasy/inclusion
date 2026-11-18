import Foundation
import InclusionDomain
import Testing
@testable import InclusionRecords

private let report = NoteDoc(text: "Invasive ductal carcinoma. HER2 (IHC): 1+. ER 95% positive.", document: .PATHOLOGY_REPORT, title: "Biopsy", date: "2026-03-14")

@Suite struct LensStructuredTests {
    @Test func acceptsOnlyQuotedClosedListFactsFromAStructuredReading() {
        let reading: JSONValue = ["facts": [
            ["id": "her2_status", "value": "low", "quote": "HER2 (IHC):  1+"],
            ["id": "er_status", "value": "POSITIVE", "quote": "ER 95% positive"],
            ["id": "pr_status", "value": "POSITIVE", "quote": "PR 80% positive"], // not in the report
            ["id": "age_years", "value": 54, "quote": "Invasive"], // not on the closed list
            ["id": "her2_status", "value": "MAYBE", "quote": "HER2 (IHC): 1+"], // not in the domain
        ]]
        let got = validateLens(reading, report)
        #expect(got.map(\.id) == ["her2_status", "er_status"])
        #expect(got.first?.value == "LOW")
        #expect(got.allSatisfy { $0.method == .DEVICE_MODEL && $0.source.date == "2026-03-14" })
    }

    @Test func aTextReplyIsCheckedExactlyLikeAStructuredOne() {
        let text = "```json\n{\"facts\":[{\"id\":\"her2_status\",\"value\":\"LOW\",\"quote\":\"HER2 (IHC): 1+\"}]}\n```"
        #expect(validateLens(text, report) == validateLens(["facts": [["id": "her2_status", "value": "LOW", "quote": "HER2 (IHC): 1+"]]], report))
        #expect(validateLens("not json", report).isEmpty)
        #expect(validateLens(["facts": "nope"], report).isEmpty)
    }
}

private func confirmed(_ id: String, _ v: JSONValue) -> ForgedFact {
    ForgedFact(candidate: Candidate(id: id, value: v, method: .PATIENT, source: FactSource(document: .MANUAL)), status: .CONFIRMED, updatedAt: "t")
}

@Suite struct InterviewTests {
    @Test func plansBreastQuestionsOnlyForBreastCancer() {
        let breast = interviewPlan(["primary_cancer": confirmed("primary_cancer", "BREAST")]).map(\.id)
        #expect(breast.contains("her2_status") && !breast.contains("egfr_status"))
        let lung = interviewPlan(["primary_cancer": confirmed("primary_cancer", "NSCLC"), "sex_at_birth": confirmed("sex_at_birth", "MALE")])
        #expect(lung.map(\.id).contains("egfr_status") && !lung.map(\.id).contains("pregnancy_status"))
        #expect(lung.first == PlannedStep(id: "primary_cancer", known: true))
    }

    @Test func freeTextOnlyForValuesAModelCanMapWithoutArithmetic() {
        #expect(acceptsFreeText("her2_status") && acceptsFreeText("ecog") && acceptsFreeText("measurable_disease"))
        #expect(!acceptsFreeText("last_systemic_therapy_date") && !acceptsFreeText("prior_therapy_classes"))
    }

    @Test func thePromptCarriesOnlyTheAnswerAndTheFactsClosedList() {
        let p = interviewPrompt("her2_status", "my report says HER2 1+")
        #expect(p.contains("one of NEGATIVE, LOW, POSITIVE") && p.contains("my report says HER2 1+") && p.contains("IHC 1+ is LOW"))
        #expect(interviewPrompt("age_years", "54").contains("a whole number in years from 0 to 130"))
        #expect(cleanAnswer("  a \n b  ") == "a b")
        #expect(cleanAnswer("   ") == nil)
    }

    @Test func validatesFailClosed() {
        let answer = "My report says HER2 1+, and I'm fifty four. I can do light work."
        #expect(validateInterview("her2_status", ["value": "LOW", "quote": "HER2 1+"], answer) == InterviewReading(value: "LOW", quote: "HER2 1+"))
        // The quote must be the person's own words.
        #expect(validateInterview("her2_status", ["value": "LOW", "quote": "HER2 low"], answer) == nil)
        // Numbers must be stated in the quote, never inferred or stripped from words.
        #expect(validateInterview("ecog", ["value": 1, "quote": "I can do light work"], answer) == nil)
        #expect(validateInterview("ecog", ["value": "1", "quote": "ECOG 1"], "Doctor says ECOG 1") == InterviewReading(value: 1, quote: "ECOG 1"))
        #expect(validateInterview("prior_lines_metastatic", ["value": "two", "quote": "two plans"], "two plans so far") == nil)
        #expect(validateInterview("prior_lines_metastatic", ["value": 2, "quote": "two plans"], "two plans so far") == InterviewReading(value: 2, quote: "two plans"))
        #expect(validateInterview("measurable_disease", ["value": "true", "quote": "yes it can be measured"], "yes it can be measured") == InterviewReading(value: true, quote: "yes it can be measured"))
        #expect(validateInterview("her2_status", ["value": nil, "quote": ""], answer) == nil)
        #expect(validateInterview("last_systemic_therapy_date", ["value": "2026-01-01", "quote": "2026"], "2026") == nil)
        #expect(validateInterview("her2_status", "{\"value\":\"LOW\",\"quote\":\"HER2 1+\"}", answer)?.value == "LOW")
    }

    @Test func mentionsNumberInDigitsOrEnglishWords() {
        #expect(mentionsNumber("I had 2 lines", 2))
        #expect(!mentionsNumber("I had 12 lines", 2))
        #expect(mentionsNumber("two lines", 2))
        #expect(mentionsNumber("LVEF 55.5%", 55.5))
        #expect(!mentionsNumber("LVEF 55.55%", 55.5))
    }
}
