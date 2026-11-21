// Results Before the Call: the narrative and report-term sections of the shared vectors
// (packages/conformance/results/results.json), plus the FHIR results reader, the photo validator and
// the demo feeds.
import Foundation
import InclusionDomain
import Testing

@testable import InclusionRecords

private let results: JSONValue = RecordsJSON.parse(
    try! String(contentsOf: Shared.root.deletingLastPathComponent().appendingPathComponent("results/results.json"), encoding: .utf8))!

private func reading(_ r: NarrativeReading) -> JSONValue {
    [
        "impression": .array(r.impression.map(JSONValue.string)),
        "comparison": .array(r.comparison.map(JSONValue.string)),
        "changes": .array(r.changes.map(JSONValue.string)),
        "method": .string(r.method.rawValue),
        "dropped": .number(Double(r.dropped)),
    ]
}

@Suite struct ResultsRecordsTests {
    @Test func narrativeVectors() throws {
        let cases = try #require(results["narrative"]?.arrayValue)
        #expect(cases.count >= 5)
        for c in cases {
            let text = try #require(c["text"]?.stringValue)
            let r = c["reply"]?.stringValue.map { validateNarrative($0, text) } ?? readNarrativeRules(text)
            #expect(reading(r) == c["expect"], "\(c["id"]?.stringValue ?? "?")")
        }
    }

    @Test func reportTermsSplitLikeTheWeb() throws {
        let glossary = Glossary(json: Shared.text("glossary.json"))
        #expect(glossary != nil)
        let terms = ReportGlossary(glossary: glossary)
        let shared = try #require(results["terms"]?["terms"]?.arrayValue)
        #expect(shared.map { $0["id"]?.stringValue ?? "" } == reportTerms.map(\.id))
        for (s, mine) in zip(shared, reportTerms) {
            #expect((s["patterns"]?.arrayValue ?? []).compactMap { $0["source"]?.stringValue } == mine.patterns)
        }
        for e in try #require(results["terms"]?["examples"]?.arrayValue) {
            let text = try #require(e["text"]?.stringValue)
            let want: [TermSegment] = (e["segments"]?.arrayValue ?? []).map { s in
                let ref: TermRef? =
                    s["term"]?["glossary"]?.stringValue.map(TermRef.glossary)
                    ?? s["term"]?["report"]?.stringValue.map(TermRef.report)
                return TermSegment(text: s["text"]?.stringValue ?? "", term: ref)
            }
            #expect(terms.segments(text) == want, "\(text)")
        }
    }

    @Test func readsTheDemoFeedLikeAPortal() {
        let first = resultsOf(demoFeed("rosa")[0].resources)
        #expect(first.labs.map(\.code) == ["anc", "platelets", "hemoglobin", "wbc", "cea"])
        #expect(first.labs[0].low == 1.5 && first.labs[0].ref == "Observation/rosa-cbc-1106-anc")
        let second = resultsOf(demoFeed("rosa")[1].resources)
        let ct = second.reports.first
        #expect(ct?.kind == .imaging && ct?.code == "ct")
        #expect(readNarrativeRules(ct?.text ?? "").changes.first == "New 6 mm nodule in the left upper lobe, too small to characterize.")
        #expect(demoFeed("nobody").isEmpty)
    }

    @Test func photoKeepsOnlyWhatIsPrintedAndChecked() {
        let reply = """
            {"title":"CBC","date":"2026-11-19","labs":[{"name":"Absolute neutrophils","value":1.8,"unit":"10*3/uL","low":1.5,"high":8},{"name":"Mystery marker","value":3},{"name":"Platelets","value":999}],"impression":["New 6 mm nodule.","You will be fine."],"comparison":[]}
            """
        let words = "CBC Absolute neutrophils 1.8 10*3/uL Platelets 165 IMPRESSION New 6 mm nodule."
        let r = validatePhoto(reply, words: words, today: "2026-11-21", id: "p1")
        #expect(r.labs == 1 && r.sentences == 1 && r.dropped == 3)
        let blind = validatePhoto(reply, words: nil, today: "2026-11-21", id: "p1")
        #expect(blind.sentences == 0 && blind.labs == 2)
        #expect(resultsOf(r.resources).labs.first?.code == "anc")
    }
}
