// The weekly Symptom Story in the brief: the same JSON as the web (packages/conformance/pulse), in
// the shared brief and in the PDF's document, only when this week has check-ins.
import Foundation
import Testing
@testable import InclusionApplication
@testable import InclusionDomain

extension PulseTests {
    static let storyFixture: JSONValue = try! JSONDecoder().decode(JSONValue.self, from: Data(Files.text("pulse/story-brief-rosa.json").utf8))

    @Test func theStoryKeepsTheWebsJSONShape() throws {
        let today = try #require(Self.storyFixture["today"]?.stringValue)
        let pulse = PulseJSON.encode(samplePulse("rosa", today: today, program: Self.program))
        let story = try #require(briefSymptomStory(pulse, today: today))
        #expect(symptomStoryJSON(story) == Self.storyFixture["symptomStory"])
    }

    @Test func theDemoBriefCarriesTheStoryButNotThePatientsWords() async throws {
        let (c, pulse) = await pair(device: NoModel(), user: SessionUser(uid: "demo", anonymous: true))
        _ = c.loadSample("rosa")
        c.confirmAllFacts()
        pulse.seedDemoIfNeeded()
        for _ in 0..<100 where c.insights == nil { await Task.yield(); try? await Task.sleep(nanoseconds: 10_000_000) }
        let brief = try #require(c.buildBriefJSON(extra: ["agenda": .array([])]))
        #expect(brief["symptomStory"] == Self.storyFixture["symptomStory"])
        #expect(brief["agenda"] != nil)
        let text = String(data: try JSONEncoder().encode(brief), encoding: .utf8) ?? ""
        #expect(!text.contains("can't eat much"))
        #expect(c.briefDocument()?.symptomStory?.logged == 6)
    }

    @Test func noCheckInsThisWeekMeansNoSection() {
        #expect(briefSymptomStory(nil, today: "2026-11-21") == nil)
        let old = PulseJSON.encode(samplePulse("rosa", today: "2026-10-01", program: Self.program))
        #expect(briefSymptomStory(old, today: "2026-11-21") == nil)
        #expect(withSymptomStory(.object(["a": .number(1)]), nil) == .object(["a": .number(1)]))
    }
}
