import Foundation
import Testing
@testable import InclusionDomain

private let now = CivilDate(y: 2026, m: 11, d: 20)

private func predicate(_ json: String) throws -> CriteriaPredicate {
    CriteriaPredicate(json: try JSONValue.parse(json))
}

/// A leaf with a fixed truth value: age_years against a threshold, or a missing lvef_percent.
private func leaf(_ t: Truth) -> CriteriaPredicate {
    switch t {
    case .unknown: .gte(fact: "lvef_percent", value: 50)
    case .true: .gte(fact: "age_years", value: 18)
    case .false: .gte(fact: "age_years", value: 99)
    }
}

private let ageOnly: Facts = ["age_years": FactInput(value: 50)]

private func and(_ a: Truth, _ b: Truth) -> Truth {
    a == .false || b == .false ? .false : a == .unknown || b == .unknown ? .unknown : .true
}

private func or(_ a: Truth, _ b: Truth) -> Truth {
    a == .true || b == .true ? .true : a == .unknown || b == .unknown ? .unknown : .false
}

@Suite struct KleeneTests {
    static let pairs: [(Truth, Truth)] = [Truth.true, .false, .unknown].flatMap { a in
        [Truth.true, .false, .unknown].map { (a, $0) }
    }

    @Test(arguments: pairs)
    func allAndAnyFollowKleeneLogic(_ a: Truth, _ b: Truth) {
        #expect(evaluate(.all([leaf(a), leaf(b)]), ageOnly, now).truth == and(a, b))
        #expect(evaluate(.any([leaf(a), leaf(b)]), ageOnly, now).truth == or(a, b))
    }

    @Test func reportsUnknownFactsOnlyWhenTheResultIsUnknown() {
        let decided = evaluate(.any([leaf(.true), leaf(.unknown)]), ageOnly, now)
        #expect(decided.truth == .true)
        #expect(decided.unknownFacts.isEmpty)
        #expect(decided.facts == ["age_years", "lvef_percent"])
        let open = evaluate(.all([leaf(.true), leaf(.unknown)]), ageOnly, now)
        #expect(open.truth == .unknown)
        #expect(open.unknownFacts == ["lvef_percent"])
        #expect(open.reasons == [.factMissing])
    }
}

@Suite struct MalformedPredicateTests {
    static let bad = [
        #"{"op":"gte","fact":"shoe_size","value":9}"#,
        #"{"op":"gte","fact":"her2_status","value":1}"#,
        #"{"op":"eq","fact":"age_years","value":"54"}"#,
        #"{"op":"in","fact":"her2_status","value":["LOW","PURPLE"]}"#,
        #"{"op":"in","fact":"her2_status","value":[]}"#,
        #"{"op":"exists","fact":"age_years","value":["X"]}"#,
        #"{"op":"exists","fact":"conditions","value":["NOT_A_CONDITION"]}"#,
        #"{"op":"elapsedAtLeast","fact":"age_years","value":{"days":1}}"#,
        #"{"op":"elapsedAtLeast","fact":"diagnosis_date","value":{"days":1,"months":1}}"#,
        #"{"op":"withinMonths","fact":"diagnosis_date","value":-1}"#,
        #"{"op":"between","fact":"age_years","value":{"min":1}}"#,
        #"{"op":"all","args":[]}"#,
        #"{"op":"not","args":[]}"#,
        // Beyond the TypeScript unit tests: shapes the typed decoder must keep as malformed.
        #"{"op":"gte","fact":"age_years","value":true}"#,
        #"{"op":"gte","fact":"age_years"}"#,
        #"{"op":"gte","fact":5,"value":1}"#,
        #"{"op":"in","fact":"stage","value":["IV",{}]}"#,
        #"{"op":"exists","fact":"metastatic_sites","value":["SKIN_SOFT_TISSUE"]}"#,
        #"{"op":"withinMonths","fact":"diagnosis_date","value":1.5}"#,
        #"{"op":"any"}"#,
        #"{"fact":"age_years","value":1}"#,
        #"[1]"#,
    ]

    @Test(arguments: bad)
    func failsClosedToUnknown(_ json: String) throws {
        let facts: Facts = [
            "age_years": FactInput(value: 54),
            "her2_status": FactInput(value: "LOW"),
            "diagnosis_date": FactInput(value: "2026-01-01"),
            "metastatic_sites": FactInput(value: ["SKIN_SOFT_TISSUE"], complete: true),
        ]
        let e = evaluate(try predicate(json), facts, now)
        #expect(e.truth == .unknown)
        #expect(e.reasons.contains(.predicateInvalid))
        #expect(e.unknownFacts.isEmpty)
    }

    @Test func keepsTheFactOfAMalformedLeafForTheEvidenceTrail() throws {
        let p = try predicate(#"{"op":"not","fact":"age_years","value":1}"#)
        #expect(p == .malformed(op: "not", fact: "age_years"))
        #expect(evaluate(p, [:], now).facts == ["age_years"])
        #expect(factsOf(p) == ["age_years"])
        let noFact = try predicate(#"{"op":"gte","value":1}"#)
        #expect(evaluate(noFact, [:], now).facts == [""])
        #expect(factsOf(noFact).isEmpty)
    }

    @Test func aMalformedCriterionDoesNotDropItsTrial() throws {
        let json = #"""
            {"id":"h1","kind":"INCLUSION","span":"x","op":"lte","fact":"age_years","value":"old"}
            """#
        let c = try JSONDecoder().decode(HardCriterion.self, from: Data(json.utf8))
        #expect(c.predicate == .malformed(op: "lte", fact: "age_years"))
        #expect(c.key)
    }
}

@Suite struct PatientProtectionTests {
    @Test func neverFailsACriterionOfAnyFixtureWhenNothingIsKnown() throws {
        let trials = try ConformanceFiles.loadAllFixtures()
        let results = try screen(ScreenInput(facts: [:], trials: trials, profile: nil, verdicts: [:], now: "2026-11-20"))
        for t in results.trials { #expect(t.reasons.isEmpty, "\(t.nctId)") }
    }

    @Test(arguments: ["rosa", "daniel", "mei"])
    func neverTurnsACriterionIntoFailWhenAFactIsRemoved(_ persona: String) throws {
        let trials = try ConformanceFiles.loadAllFixtures()
        let facts = try ConformanceFiles.loadPersona(persona)
        let before = try screen(ScreenInput(facts: facts, trials: trials, profile: nil, verdicts: [:], now: "2026-11-20"))
        var failsBefore: [String: Set<String>] = [:]
        for t in before.trials { failsBefore[t.nctId] = Set(t.reasons) }
        for fact in facts.keys.sorted() {
            var rest = facts
            rest[fact] = nil
            let after = try screen(ScreenInput(facts: rest, trials: trials, profile: nil, verdicts: [:], now: "2026-11-20"))
            for t in after.trials {
                // A trial excluded before (another cancer type) has nothing to compare against.
                guard let allowed = failsBefore[t.nctId] else { continue }
                for r in t.reasons { #expect(allowed.contains(r), "\(t.nctId) \(r) after removing \(fact)") }
            }
        }
    }

    @Test func neverProvesAbsenceOnAnUnconfirmedList() {
        let p = CriteriaPredicate.absent(fact: "conditions", members: ["HIV"])
        #expect(evaluate(p, ["conditions": FactInput(value: [])], now).truth == .unknown)
        #expect(evaluate(p, ["conditions": FactInput(value: [], complete: false)], now).truth == .unknown)
        #expect(evaluate(p, ["conditions": FactInput(value: [], complete: true)], now).truth == .true)
        #expect(evaluate(p, ["conditions": FactInput(value: ["HIV"])], now).truth == .false)
    }

    @Test func treatsALabWithoutADateFromTheFutureOrPastItsWindowAsUnknown() {
        let p = CriteriaPredicate.gte(fact: "anc", value: 1.5)
        #expect(evaluate(p, ["anc": FactInput(value: 2)], now).reasons == [.factUndated])
        #expect(evaluate(p, ["anc": FactInput(value: 2, observedAt: "2026-12-01")], now).reasons == [.factInvalid])
        #expect(evaluate(p, ["anc": FactInput(value: 2, observedAt: "2026-08-19")], now).reasons == [.factStale])
        #expect(evaluate(p, ["anc": FactInput(value: 2, observedAt: "2026-08-20")], now).truth == .true)
    }

    @Test func appliesSetImplications() {
        let p = CriteriaPredicate.exists(fact: "prior_therapy_classes", members: ["CHEMOTHERAPY"])
        #expect(evaluate(p, ["prior_therapy_classes": FactInput(value: ["PLATINUM"])], now).truth == .true)
    }

    @Test func comparesFactValuesLikeJavaScript() {
        let p = CriteriaPredicate.in(fact: "ecog", values: [.number(0), .number(1)])
        let ecog = { (v: JSONValue) in ["ecog": FactInput(value: v, observedAt: "2026-11-01")] as Facts }
        #expect(evaluate(p, ecog(1.0), now).truth == .true)  // 1 and 1.0 are one value
        #expect(evaluate(p, ecog(1.5), now).reasons == [.factInvalid])  // integer facts need a whole number
        #expect(evaluate(p, ecog(true), now).reasons == [.factInvalid])  // a boolean is not a number
        #expect(evaluate(p, ecog("1"), now).reasons == [.factInvalid])  // a string is not a number
        let her2 = CriteriaPredicate.eq(fact: "her2_status", value: .string("LOW"))
        #expect(evaluate(her2, ["her2_status": FactInput(value: "LOW")], now).truth == .true)
        // U+212A KELVIN SIGN is canonically equivalent to "K" in Swift, but not the same code units.
        #expect(
            evaluate(.exists(fact: "metastatic_sites", members: ["SKIN_SOFT_TISSUE"]),
                     ["metastatic_sites": FactInput(value: ["S\u{212A}IN_SOFT_TISSUE"])], now).reasons == [.factInvalid])
    }
}
