// The demo pack, case for case with apps/web/src/application/patient/demoPack.test.ts.
import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

@Suite struct DemoPackTests {
    let facts = Screening.facts
    let nowIso = "2026-11-16T10:00:00Z"
    let today = "2026-11-16"

    func pack(builtAt: String = "2026-11-15T08:00:00Z", samples: [String: DemoPackSample]? = nil) -> DemoPack {
        DemoPack(bundleVersion: 4, builtAt: builtAt, model: "gemini-3.5-flash-lite", models: nil,
                 samples: samples ?? ["rosa": DemoPackSample(signature: factsSignature(facts), verdicts: ["q1": .doesNotApply])])
    }

    func verdicts(_ p: DemoPack?, _ sample: String? = "rosa", _ f: Facts? = nil, _ version: Int? = 4, today: String? = nil) -> Verdicts? {
        packVerdicts(p, sampleId: sample, facts: f ?? facts, bundleVersion: version, nowIso: nowIso, today: today ?? self.today)
    }

    var edited: Facts {
        var f = facts
        f["ecog"] = FactInput(value: 2)
        return f
    }

    @Test func parsesAPackAndDropsAnythingThatIsNotAVerdict() {
        let p = parseDemoPack(["v": 1, "bundleVersion": 4, "builtAt": "2026-11-15T08:00:00Z",
                               "samples": ["rosa": ["signature": "s", "verdicts": ["a": "APPLIES", "b": "MAYBE", "c": 3]], "bad": 1]])
        #expect(p?.samples == ["rosa": DemoPackSample(signature: "s", verdicts: ["a": .applies])])
        #expect(p?.model == "" && p?.models == nil)
        #expect(parseDemoPack(["v": 2]) == nil)
        #expect(parseDemoPack("nope") == nil)
    }

    @Test func anyEditChangesTheSignature() {
        #expect(factsSignature(edited) != factsSignature(facts))
    }

    @Test func appliesOnlyToTheSameSampleAndFactsFromThisListOrAnEarlierOne() {
        #expect(verdicts(pack()) == ["q1": .doesNotApply])
        #expect(verdicts(pack(), "mei") == nil)
        // Answers are keyed by question text: an earlier list's pack still answers a newer list.
        #expect(verdicts(pack(), "rosa", nil, 5) == ["q1": .doesNotApply])
        // Never a pack from a newer list than the one on this device.
        #expect(verdicts(pack(), "rosa", nil, 3) == nil)
        #expect(verdicts(pack(), "rosa", nil, nil) == nil)
        #expect(verdicts(pack(), "rosa", edited) == nil)
        #expect(verdicts(nil) == nil)
        #expect(verdicts(pack(), nil) == nil)
    }

    @Test func aPackWithoutSummariesIsUsedFor14DaysOnly() {
        #expect(verdicts(pack(builtAt: "2026-10-01T00:00:00Z")) == nil)
    }

    @Test func aPackWithSummariesAppliesWhileTheSummaryIsTheSameHoweverOld() throws {
        let summary = try summarize(facts, today).text
        func withSummary(_ text: String) -> DemoPack {
            pack(builtAt: "2026-09-01T00:00:00Z",
                 samples: ["rosa": DemoPackSample(signature: factsSignature(facts), verdicts: ["q1": .applies], summary: text)])
        }
        #expect(verdicts(withSummary(summary)) == ["q1": .applies])
        // Months later "N months since" moves on: the model would see other input, so no answer.
        #expect(verdicts(withSummary(summary), today: "2027-03-16") == nil)
        #expect(verdicts(withSummary("F1 other")) == nil)
    }

    @Test func parsesWhichModelAnsweredEachQuestion() throws {
        let p = try #require(parseDemoPack([
            "v": 1, "bundleVersion": 4, "builtAt": "2026-11-15T08:00:00Z", "model": "a + b", "models": ["gemini-x", "Gemini Nano", 7],
            "samples": ["rosa": ["signature": "s", "summary": "F1 x=1", "verdicts": ["q1": "APPLIES", "q2": "UNKNOWN"],
                                 "answeredBy": ["q1": 1, "q2": -1, "q3": 0]]],
        ]))
        #expect(p.models == ["gemini-x", "Gemini Nano"])
        #expect(p.samples["rosa"]?.answeredBy == ["q1": 1])
        #expect(p.samples["rosa"]?.summary == "F1 x=1")
        #expect(packModel(p, sampleId: "rosa", qhash: "q1") == "Gemini Nano")
        #expect(packModel(p, sampleId: "rosa", qhash: "q2") == "a + b")
    }

    @Test func looksBackAFewListsForAPackNewestFirst() {
        #expect(demoPackVersions(7) == [7, 6, 5, 4])
        #expect(demoPackVersions(2) == [2, 1])
    }

    @Test func aDemoSeededWithThePackScreensWithZeroModelCallsAndTheSameResults() async throws {
        // What the server does once per bundle (build-demo-pack.ts): screen with a real judge.
        let server = AnsweringJudge(.doesNotApply, .IN_CLOUD)
        let built = try await Screening.run(server, mode: .DEVICE_ONLY)
        #expect(!server.asked.isEmpty)
        // What every demo does: start from the pack's answers.
        let demo = AnsweringJudge(.doesNotApply)
        let out = try await Screening.run(demo, mode: .DEVICE_ONLY, verdicts: built.verdicts)
        #expect(demo.asked.isEmpty)
        #expect(out.results == built.results)
    }

    @Test func tellsAMissingOrOutdatedPackFromFactsThatWereEdited() {
        let p = parseDemoPack(["v": 1, "bundleVersion": 4, "builtAt": "2026-11-10T00:00:00Z", "samples": [:]])
        let now = "2026-11-15T00:00:00Z"
        #expect(packAvailable(p, bundleVersion: 4, nowIso: now))
        // An earlier list's pack serves a newer list; a newer list's pack never serves an older one.
        #expect(packAvailable(p, bundleVersion: 5, nowIso: now))
        #expect(!packAvailable(p, bundleVersion: 3, nowIso: now))
        #expect(!packAvailable(nil, bundleVersion: 4, nowIso: now))
        #expect(!packAvailable(p, bundleVersion: 4, nowIso: "2026-12-15T00:00:00Z"))
        // A pack that answered nothing for this sample is not ready for it.
        #expect(!packAvailable(p, bundleVersion: 4, nowIso: now, sampleId: "rosa"))
        let full = parseDemoPack(["v": 1, "bundleVersion": 4, "builtAt": "2026-11-10T00:00:00Z",
                                  "samples": ["rosa": ["signature": "s", "verdicts": ["q": "APPLIES"]]]])
        #expect(packAvailable(full, bundleVersion: 4, nowIso: now, sampleId: "rosa"))
    }
}
