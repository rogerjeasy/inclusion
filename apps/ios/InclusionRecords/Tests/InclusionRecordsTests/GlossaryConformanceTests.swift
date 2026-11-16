// The Swift glossary must split the shared example texts exactly like the web
// (packages/conformance/records/glossary.json).
import Testing
@testable import InclusionRecords

@Suite struct GlossaryConformanceTests {
    @Test func splitsEveryExampleLikeTheWeb() throws {
        let glossary = try #require(Glossary(json: Shared.text("glossary.json")))
        let examples = try #require(Shared.json("glossary.json")["examples"]?.arrayValue)
        #expect(!examples.isEmpty)
        for e in examples {
            let text = try #require(e["text"]?.stringValue)
            let want = (e["segments"]?.arrayValue ?? []).map { GlossarySegment(text: $0["text"]?.stringValue ?? "", term: $0["term"]?.stringValue) }
            #expect(glossary.segments(text) == want, "\(text)")
        }
        #expect(Set(glossary.ids).count == glossary.ids.count)
    }
}
