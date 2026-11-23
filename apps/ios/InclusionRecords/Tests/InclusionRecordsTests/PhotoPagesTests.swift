// Photos on iOS: a paper report's recognized text is read by rules (printed lab lines, IMPRESSION and
// COMPARISON sections) into the same reply the model gives, and validatePhoto checks it against the text.
import Foundation
import InclusionDomain
import Testing

@testable import InclusionRecords

@Suite struct PhotoPagesTests {
    @Test func printedLabLinesBecomeCheckedLabResults() throws {
        let text = try #require(SamplePaperReports.texts["rosa"])
        let reply = readPrintedReport(text)
        let r = validatePhoto(reply, words: text, today: "2026-11-21", id: "p1")
        let labs = resultsOf(r.resources).labs
        #expect(Set(labs.map(\.code)) == ["wbc", "hemoglobin", "platelets", "anc"])
        #expect(labs.first { $0.code == "platelets" }?.value == 172)
        #expect(labs.allSatisfy { $0.date.hasPrefix("2026-11-10") })
        #expect(r.dropped == 0)
    }

    @Test func everySamplePageReadsAtLeastOneLab() {
        for (id, text) in SamplePaperReports.texts {
            let r = validatePhoto(readPrintedReport(text), words: text, today: "2026-11-21", id: id)
            #expect(r.labs >= 3, "\(id)")
            #expect(text.contains("(synthetic)"), "a demo page says it is synthetic")
        }
    }

    @Test func unknownNamesAndProseAreIgnored() {
        let text = "Visit note\nMystery marker 12 U/L\nThe patient feels 2 times better.\nIMPRESSION: Stable disease. No new lesions."
        let reply = RecordsJSON.parse(readPrintedReport(text))
        #expect(reply?["labs"]?.arrayValue?.isEmpty == true)
        #expect(reply?["impression"]?.arrayValue?.isEmpty == false)
        let r = validatePhoto(readPrintedReport(text), words: text, today: "2026-11-21", id: "p1")
        #expect(r.labs == 0 && r.sentences >= 1)
    }

    @Test func thePromptCarriesTheTextAndAsksOnlyToCopy() {
        let p = reportPhotoTextPrompt("Platelets 172")
        #expect(p.contains("Platelets 172") && p.contains("Do not change any word"))
    }
}
