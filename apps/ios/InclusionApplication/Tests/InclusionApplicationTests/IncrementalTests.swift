import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

/// MAT-11: incremental re-screening gives exactly the full screening's results, edit after edit.
@Suite struct IncrementalTests {
    struct Lcg { var s: UInt64; mutating func next(_ n: Int) -> Int { s = s &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407; return Int((s >> 33) % UInt64(n)) } }

    func rosa() throws -> Facts {
        let s = TestData().sample("rosa")!
        let imp = mapFhir(try resourcesOf(s.bundle), now: "2026-11-15", drugs: TestData().drugs)
        return engineFacts(InclusionRecords.confirmAll(forge([:], imp.candidates + s.intake, at: "t"), at: "t"))
    }

    @Test(arguments: [1, 7, 42])
    func equalsAFullScreeningAfterEveryEdit(seed: Int) throws {
        var rng = Lcg(s: UInt64(seed))
        var input = ScreenInput(facts: try rosa(), trials: Files.programs, profile: nil, verdicts: [:], now: "2026-11-15", shortlistSize: 30)
        let screener = IncrementalScreener()
        #expect(try screener.screen(input) == screen(input))
        let edits: [(inout ScreenInput, inout Lcg) -> Void] = [
            { i, r in i.facts["ecog"] = FactInput(value: .number(Double(r.next(5))), observedAt: "2026-11-01") },
            { i, r in i.facts["prior_lines_metastatic"] = FactInput(value: .number(Double(r.next(5)))) },
            { i, _ in i.facts["brain_mets_status"] = nil },
            { i, r in i.facts["her2_status"] = FactInput(value: .string(["NEGATIVE", "LOW", "POSITIVE"][r.next(3)])) },
            { i, r in
                let qs = i.trials.flatMap(\.soft)
                if !qs.isEmpty { i.verdicts[qs[r.next(qs.count)].qhash] = Verdict.allCases[r.next(3)] }
            },
            { i, r in i.profile = r.next(2) == 0 ? nil : LocationProfile(lat: 40, lon: -83, radiusKm: Double(100 + r.next(2000))) },
            { i, r in
                // A new bundle: one trial amended (a new rule), one dropped.
                var t = i.trials
                let k = r.next(t.count)
                t[k] = t[k].with(hard: t[k].hard + [HardCriterion(id: "hx\(r.next(9))", kind: .inclusion, span: "ECOG 0",
                                                                   predicate: CriteriaPredicate(json: ["op": "lte", "fact": "ecog", "value": 0]))])
                if t.count > 3 { t.remove(at: r.next(t.count)) }
                i.trials = t
            },
            { i, r in i.now = ["2026-11-15", "2026-12-20"][r.next(2)] },
        ]
        for _ in 0..<40 {
            edits[rng.next(edits.count)](&input, &rng)
            #expect(try screener.screen(input) == screen(input))
        }
    }

    @Test func oneEditedFactReScreensOnlyTheTrialsThatReadIt() throws {
        var input = ScreenInput(facts: try rosa(), trials: Files.programs, profile: nil, verdicts: [:], now: "2026-11-15")
        let screener = IncrementalScreener()
        _ = try screener.screen(input)
        #expect(screener.screened == Files.programs.count && screener.reused == 0)
        input.facts["lvef_percent"] = FactInput(value: 61, observedAt: "2026-11-01")
        _ = try screener.screen(input)
        let readers = Files.programs.filter { factsReadBy($0).contains("lvef_percent") }.count
        #expect(screener.screened == readers && screener.reused == Files.programs.count - readers)
        _ = try screener.screen(input)
        #expect(screener.screened == 0)
    }
}
