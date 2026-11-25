import Foundation
import Testing
@testable import InclusionDomain

private let facts: Facts = [
    "age_years": FactInput(value: 54),
    "ecog": FactInput(value: 1, observedAt: "2026-09-01"),
    "anc": FactInput(value: 1.8, observedAt: "2026-10-01"),
    "last_chemotherapy_date": FactInput(value: "2026-08-10"),
]

private func summary() throws -> DeidentifiedSummary { try summarize(facts, "2026-11-20") }

@Suite struct JudgeToolsTests {
    @Test func looksUpAFactByLabelIdOrDeidentifiedName() throws {
        let s = try summary()
        #expect(JudgeTools.lookUpFact(s, "F33") == "F33 ecog=1 (2 months old)")
        #expect(JudgeTools.lookUpFact(s, "f33") == "F33 ecog=1 (2 months old)")
        #expect(JudgeTools.lookUpFact(s, "ecog") == "F33 ecog=1 (2 months old)")
        #expect(JudgeTools.lookUpFact(s, "months_since_last_chemotherapy") == "F30 months_since_last_chemotherapy=3")
        #expect(JudgeTools.lookUpFact(s, "F99").hasPrefix("No fact"))
    }

    @Test func latestLabAnswersByCommonNamesAndNeverInventsAValue() throws {
        let s = try summary()
        #expect(JudgeTools.latestLab(s, "Absolute neutrophil count") == "F35 anc=1.8 (1 month old)")
        #expect(JudgeTools.latestLab(s, "ANC") == "F35 anc=1.8 (1 month old)")
        #expect(JudgeTools.latestLab(s, "platelets") == "F36 platelets=UNKNOWN")
        #expect(JudgeTools.latestLab(s, "blood sugar").hasPrefix("No lab named"))
    }

    @Test func daysSinceCountsWholeDaysToToday() {
        #expect(JudgeTools.daysSince("2026-11-01", today: "2026-11-20") == "19 days have passed since 2026-11-01.")
        #expect(JudgeTools.daysSince("2026-11", today: "2026-11-20") == "19 days have passed since 2026-11-01.")
        #expect(JudgeTools.daysSince("2026-12-01", today: "2026-11-20") == "2026-12-01 is 11 days in the future.")
        #expect(JudgeTools.daysSince("last week", today: "2026-11-20") == "Not a date. Use YYYY-MM-DD.")
    }

    @Test func recordVerdictsArgumentsPassTheSameValidatorAsText() throws {
        let s = try summary()
        let batch = JudgeBatch(questions: [
            JudgeQuestion(label: "q1", qhash: "sha256:1", question: "ECOG 0 or 1?", facts: ["ecog"]),
            JudgeQuestion(label: "q2", qhash: "sha256:2", question: "ANC at least 1.5?", facts: ["anc"]),
        ])
        let args = JudgeTools.verdictsPayload([("q1", "APPLIES", ["F33"]), ("q2", "APPLIES", ["F33"])])
        let v = validateJudgeReply(.tool(args: args), batch, s)
        #expect(v.map(\.reason) == [.accepted, .citedFactNotInQuestion])
        #expect(v.map(\.verdict) == [.applies, .unknown])
        // No call at all fails closed and is retried later, never cached.
        let none = validateJudgeReply(.tool(args: .null), batch, s)
        #expect(none.allSatisfy { $0.verdict == .unknown && $0.reason == .schemaMismatch && !$0.cacheable })
    }

    @Test func toolPromptCarriesOnlyTheFactsTheBatchMayCite() throws {
        let s = try summary()
        let batch = JudgeBatch(questions: [JudgeQuestion(label: "q1", qhash: "sha256:1", question: "ECOG 0 or 1?", facts: ["ecog"])])
        let p = buildJudgeToolPrompt(s, batch)
        #expect(p.contains("F33 ecog=1 (2 months old)"))
        #expect(!p.contains("age_years"))
        #expect(p.contains("q1 ECOG 0 or 1? [facts: F33]"))
        #expect(p.contains("call recordVerdicts once"))
        #expect(estimateTokens(p) < estimateTokens(buildJudgePrompt(s, batch)))
    }

    /// The evaluation harness keeps a copy of this prompt (buildJudgeToolPrompt in eval/harness/e3.ts,
    /// the same case in deviceTasks.test.ts) to score iOS device runs; the two must stay identical.
    @Test func toolPromptIsTheHarnessPromptByteForByte() throws {
        let batch = JudgeBatch(questions: [
            JudgeQuestion(label: "q1", qhash: "sha256:1", question: "ECOG 0 or 1?", facts: ["ecog"]),
            JudgeQuestion(label: "q2", qhash: "sha256:2", question: "ANC at least 1.5?", facts: ["anc"]),
        ])
        #expect(buildJudgeToolPrompt(try summary(), batch) == [
            "You check one patient's facts against clinical-trial criteria.",
            "Use only the FACTS and the tools. If the facts do not answer a question, answer UNKNOWN.",
            "APPLIES means the facts show the statement is true for this patient. DOES_NOT_APPLY means the facts show it is false.",
            "Cite the F numbers you used, only from the facts listed for that question. A fact shown as UNKNOWN cannot be cited.",
            "Tools: lookUpFact(id) returns one fact; latestLab(name) returns a lab's latest value and its age; daysSince(date) counts the days from a date to today.",
            "",
            "FACTS",
            "F33 ecog=1 (2 months old)",
            "F35 anc=1.8 (1 month old)",
            "",
            "QUESTIONS",
            "q1 ECOG 0 or 1? [facts: F33]",
            "q2 ANC at least 1.5? [facts: F35]",
            "",
            "When you are done, call recordVerdicts once with one entry per question: id (q1…), verdict (APPLIES, DOES_NOT_APPLY or UNKNOWN) and the F numbers you cited.",
        ].joined(separator: "\n"))
    }
}

@Suite struct AmendmentTypesTests {
    @Test func decodesRuleByRuleChangesAndAFamily() throws {
        var program = try JSONSerialization.jsonObject(with: Data(contentsOf: ConformanceFiles.fixturesDir.appendingPathComponent("NCT99000001.json"))) as! [String: Any]
        program["diff"] = [
            "fromVersion": 4, "changed": ["h2"], "changedOn": "2026-11-09", "sitesChanged": 2,
            "changes": [["criterionId": "h2", "kind": "CHANGED", "rule": "HARD", "before": "At most 2 prior lines", "after": "At most 3 prior lines"],
                        ["criterionId": "s9", "kind": "ADDED", "after": "New rule"]],
        ]
        program["family"] = ["id": "fam-ab12cd", "label": "Antibody–drug conjugates", "size": 3]
        let p = try JSONDecoder().decode(CriteriaProgram.self, from: JSONSerialization.data(withJSONObject: program))
        #expect(p.diff?.changedOn == "2026-11-09")
        #expect(p.diff?.sitesChanged == 2)
        #expect(p.diff?.changes?.first == RuleChange(criterionId: "h2", kind: .changed, rule: .hard, before: "At most 2 prior lines", after: "At most 3 prior lines"))
        #expect(p.diff?.changes?.last?.before == nil)
        #expect(p.family == TrialFamily(id: "fam-ab12cd", label: "Antibody–drug conjugates", size: 3))
        #expect(p.with(hard: []).family == p.family)
    }

    @Test func anOlderDiffWithoutTheNewFieldsStillDecodes() throws {
        let d = try JSONDecoder().decode(ProgramDiff.self, from: Data(#"{"fromVersion":3,"changed":["h1"]}"#.utf8))
        #expect(d == ProgramDiff(fromVersion: 3, changed: ["h1"]))
    }
}

@Suite struct EgressPayloadTests {
    @Test func healthDataIsNotAnEgressPayload() {
        #expect(!((Phi("HER2 low") as Any) is any EgressPayload))
        #expect((Public("bundle") as Any) is any EgressPayload)
        #expect((Sealed([1, 2]) as Any) is any EgressPayload)
        #expect((DeidentifiedSummary("F1 age_years=54") as Any) is any EgressPayload)
    }
}
