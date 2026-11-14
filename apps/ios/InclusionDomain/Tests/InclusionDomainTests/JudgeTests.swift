import Testing
@testable import InclusionDomain

private let facts: Facts = ["age_years": FactInput(value: 54), "ecog": FactInput(value: 1, observedAt: "2026-11-01")]

private func q(_ id: String, _ qhash: String, _ factsList: [String], _ question: String? = nil) -> SoftQuestion {
    let text = question ?? "Question \(id)?"
    return SoftQuestion(id: id, kind: .inclusion, span: "x", question: text, plainQuestion: text, facts: factsList, qhash: qhash)
}

private func trialWith(_ nctId: String, _ soft: [SoftQuestion]) throws -> CriteriaProgram {
    try ConformanceFiles.loadFixture("NCT99000001.json").with(nctId: nctId, hard: [], soft: soft)
}

private func screened(_ trials: [CriteriaProgram]) throws -> ScreeningResults {
    try screen(ScreenInput(facts: facts, trials: trials, profile: nil, verdicts: [:], now: "2026-11-20"))
}

@Suite struct PlanJudgingTests {
    @Test func judgesASharedQuestionOnceWithTheUnionOfItsFacts() throws {
        let trials = [
            try trialWith("NCT99100001", [q("s1", "sha256:aaaaaaaa", ["lvef_percent"])]),
            try trialWith("NCT99100002", [q("s1", "sha256:aaaaaaaa", ["conditions"])]),
        ]
        let batches = planJudging(try screened(trials), trials, [:])
        #expect(
            batches == [
                JudgeBatch(questions: [
                    JudgeQuestion(
                        label: "q1", qhash: "sha256:aaaaaaaa", question: "Question s1?", facts: ["lvef_percent", "conditions"])
                ])
            ])
    }

    @Test func capsBatchesSkipsCachedVerdictsAndOverLongQuestions() throws {
        var soft = (0..<8).map { q("s\($0 + 1)", "sha256:0000000\($0)", ["ecog"]) }
        soft.append(q("s9", "sha256:99999999", ["ecog"], String(repeating: "x", count: 301)))
        let trials = [try trialWith("NCT99100003", soft)]
        let results = try screened(trials)
        let batches = planJudging(results, trials, ["sha256:00000000": .applies])
        #expect(batches.map(\.questions.count) == [5, 2])
        let planned = batches.flatMap { $0.questions.map(\.qhash) }
        #expect(!planned.contains("sha256:00000000"))
        #expect(!planned.contains("sha256:99999999"))
        #expect(planJudging(results, trials, [:], batchSize: 3).map(\.questions.count) == [3, 3, 2])
        #expect(planJudging(results, trials, [:], batchSize: 0).map(\.questions.count) == Array(repeating: 1, count: 8))
        #expect(planJudging(results, trials, [:], batchSize: 9).map(\.questions.count) == [5, 3])
    }

    @Test func countsQuestionLengthInUTF16CodeUnits() throws {
        // 150 astral characters are 300 UTF-16 units (allowed); 151 are 302 (skipped, I10).
        let trials = [
            try trialWith(
                "NCT99100004",
                [
                    q("s1", "sha256:1", ["ecog"], String(repeating: "\u{1F600}", count: 150)),
                    q("s2", "sha256:2", ["ecog"], String(repeating: "\u{1F600}", count: 151)),
                    q("s3", "sha256:3", ["ecog"], ""),
                ])
        ]
        let planned = planJudging(try screened(trials), trials, [:]).flatMap { $0.questions.map(\.qhash) }
        #expect(planned == ["sha256:1"])
    }

    @Test func groupsByFactSignatureThenQhash() throws {
        let trials = [
            try trialWith(
                "NCT99100005",
                [
                    q("s1", "sha256:b", ["conditions"]), q("s2", "sha256:a", ["conditions"]),
                    q("s3", "sha256:c", ["ecog", "age_years"]), q("s4", "sha256:d", ["not_a_fact"]),
                ])
        ]
        let planned = planJudging(try screened(trials), trials, [:])
        // "" (no known facts) < "001,033" < "043".
        #expect(planned.flatMap { $0.questions.map(\.qhash) } == ["sha256:d", "sha256:c", "sha256:a", "sha256:b"])
        #expect(planned[0].questions.map(\.facts) == [[], ["age_years", "ecog"], ["conditions"], ["conditions"]])
    }
}

@Suite struct JudgePromptTests {
    let batch = JudgeBatch(questions: [JudgeQuestion(label: "q1", qhash: "sha256:x", question: "Is ECOG 0 or 1?", facts: ["ecog"])])

    @Test func containsTheSummaryAndTheQuestionsWithTheirCitableFacts() throws {
        let summary = try summarize(facts, "2026-11-20")
        let prompt = buildJudgePrompt(summary, batch)
        #expect(prompt.contains(summary.text))
        #expect(prompt.contains("q1 Is ECOG 0 or 1? [facts: F33]"))
        #expect(prompt.hasSuffix(#"[{"id":"q1","verdict":"APPLIES|DOES_NOT_APPLY|UNKNOWN","facts":["F\#u{2026}"]}]"#))
    }

    @Test func staysWithinTheInputBudgetForFiveQuestions() throws {
        let summary = try summarize(facts, "2026-11-20")
        let five = JudgeBatch(
            questions: (0..<5).map {
                JudgeQuestion(label: "q\($0 + 1)", qhash: "h\($0)", question: String(repeating: "y", count: 300), facts: ["ecog"])
            })
        #expect(estimateTokens(buildJudgePrompt(summary, five)) <= 1100)
    }
}

@Suite struct ValidatorTests {
    let batch = JudgeBatch(questions: [
        JudgeQuestion(label: "q1", qhash: "h1", question: "Is ECOG 0 or 1?", facts: ["ecog"]),
        JudgeQuestion(label: "q2", qhash: "h2", question: "Adequate heart function?", facts: ["lvef_percent"]),
    ])

    func run(_ text: String) throws -> [[String]] {
        validateJudgeReply(.text(text), batch, try summarize(facts, "2026-11-20")).map {
            [$0.verdict.rawValue, $0.reason.rawValue]
        }
    }

    @Test func acceptsACitedVerdictAndNeverUpgradesAnUnknown() throws {
        #expect(
            try run(#"[{"id":"q1","verdict":"APPLIES","facts":["F33"]},{"id":"q2","verdict":"UNKNOWN","facts":[]}]"#)
                == [["APPLIES", "ACCEPTED"], ["UNKNOWN", "MODEL_UNKNOWN"]])
    }

    @Test func rejectsUnavailableInventedAndOutOfQuestionCitations() throws {
        #expect(try run(#"[{"id":"q2","verdict":"APPLIES","facts":["F34"]}]"#)[1] == ["UNKNOWN", "CITED_UNAVAILABLE_FACT"])
        #expect(try run(#"[{"id":"q1","verdict":"APPLIES","facts":["F99"]}]"#)[0] == ["UNKNOWN", "CITED_UNAVAILABLE_FACT"])
        #expect(try run(#"[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]"#)[0] == ["UNKNOWN", "CITED_FACT_NOT_IN_QUESTION"])
        #expect(try run(#"[{"id":"q1","verdict":"APPLIES","facts":["ecog"]}]"#)[0] == ["UNKNOWN", "CITED_UNAVAILABLE_FACT"])
        #expect(try run(#"[{"id":"q1","verdict":"APPLIES","facts":["F33","F34"]}]"#)[0] == ["UNKNOWN", "CITED_UNAVAILABLE_FACT"])
        #expect(try run(#"[{"id":"q1","verdict":"APPLIES","facts":["F33","F33"]}]"#)[0] == ["APPLIES", "ACCEPTED"])
    }

    @Test func checksEachQuestionInOrderMissingDuplicateVerdictUnknownUncited() throws {
        #expect(try run("[]") == [["UNKNOWN", "MISSING"], ["UNKNOWN", "MISSING"]])
        #expect(
            try run(#"[{"id":"q1","verdict":"MAYBE","facts":[]},{"id":"q1","verdict":"APPLIES","facts":["F33"]}]"#)[0]
                == ["UNKNOWN", "DUPLICATE"])
        #expect(try run(#"[{"id":"q1","verdict":"MAYBE","facts":[]}]"#)[0] == ["UNKNOWN", "INVALID_VERDICT"])
        #expect(try run(#"[{"id":"q1","verdict":"applies","facts":["F33"]}]"#)[0] == ["UNKNOWN", "INVALID_VERDICT"])
        // U+212A KELVIN SIGN: Swift's == would call this "UNKNOWN"; JavaScript does not.
        #expect(try run("[{\"id\":\"q1\",\"verdict\":\"UN\u{212A}NOWN\",\"facts\":[]}]")[0] == ["UNKNOWN", "INVALID_VERDICT"])
        #expect(try run(#"[{"id":"q1","verdict":"APPLIES","facts":[]}]"#)[0] == ["UNKNOWN", "UNCITED"])
    }

    @Test func failsTheWholeBatchOnNonJSONProseWrongTypesAndNonArrayPayloads() throws {
        for text in [
            "", "Sure! [{\"id\":\"q1\"}]", #"{"id":"q1"}"#, #"[{"id":1,"verdict":"APPLIES","facts":[]}]"#,
            #"[{"id":"q1","verdict":"APPLIES","facts":"F33"}]"#, "null", "[null]",
        ] {
            let reasons = Set(try run(text).map { $0[1] })
            #expect(reasons.count == 1, "\(text)")
            #expect(reasons.isSubset(of: ["MALFORMED", "SCHEMA_MISMATCH"]), "\(text)")
        }
    }

    @Test func distinguishesMalformedFromSchemaMismatch() throws {
        let item = #"{"id":"q1","verdict":"APPLIES","facts":["F33"]}"#
        for text in ["{not json", "[" + item + ",]", "// note\n[" + item + "]", "['q1']", "[" + item + "] trailing", "NaN"] {
            #expect(try run(text)[0] == ["UNKNOWN", "MALFORMED"], "\(text)")
        }
        for text in [
            #"{"answers":[]}"#, #"{"verdicts":[],"extra":1}"#, #"[{"id":"q1","verdict":"APPLIES","facts":["F33"],"why":"x"}]"#,
            #"[{"id":"q1","verdict":"APPLIES"}]"#, "5", #""text""#, #"{"verdicts":{}}"#,
            // Duplicate keys: JSON.parse keeps the last value.
            #"{"verdicts":[],"verdicts":5}"#,
        ] {
            #expect(try run(text)[0] == ["UNKNOWN", "SCHEMA_MISMATCH"], "\(text)")
        }
        #expect(try run("{\"verdicts\":[" + item + "]}")[0] == ["APPLIES", "ACCEPTED"])
        #expect(try run(#"[{"id":"q2","verdict":"APPLIES","facts":["F33"]},{"id":"q1","verdict":"APPLIES","facts":["F1"],"facts":["F33"]}]"#)[0] == ["APPLIES", "ACCEPTED"])
    }

    @Test func stripsOneSurroundingCodeFence() throws {
        let item = #"[{"id":"q1","verdict":"APPLIES","facts":["F33"]}]"#
        for text in [
            "```json\n" + item + "\n```", "```\n" + item + "\n```", "  ```json" + item + "```  ", "```json  \n\n" + item + "\n\n```",
            "\u{FEFF}" + item + "\u{2028}",
        ] {
            #expect(try run(text)[0] == ["APPLIES", "ACCEPTED"], "\(text)")
        }
        for text in ["```JSON\n" + item + "\n```", "```json\n" + item, "``" + item + "``", "````json\n" + item + "\n````", "\u{85}" + item] {
            #expect(try run(text)[0] == ["UNKNOWN", "MALFORMED"], "\(text)")
        }
    }

    @Test func treatsEverySDKFailureAsUnknownAndKeepsItOutOfTheCache() throws {
        let summary = try summarize(facts, "2026-11-20")
        for error in [JudgeError.timeout, .busy, .quota, .sdk] {
            let v = validateJudgeReply(.error(error), batch, summary)
            #expect(v.allSatisfy { $0.verdict == .unknown && $0.reason == .modelError && !$0.cacheable })
            #expect(mergeVerdicts([:], v).isEmpty)
        }
    }

    @Test func cachesAcceptedAndDefinitiveUnknownVerdictsButNotTransientFailures() throws {
        let summary = try summarize(facts, "2026-11-20")
        let v = validateJudgeReply(.text(#"[{"id":"q1","verdict":"DOES_NOT_APPLY","facts":["F33"]}]"#), batch, summary)
        #expect(mergeVerdicts(["old": .applies], v) == ["old": .applies, "h1": .doesNotApply])
        let cited = validateJudgeReply(.text(#"[{"id":"q2","verdict":"APPLIES","facts":["F34"]}]"#), batch, summary)
        #expect(cited.map(\.cacheable) == [false, true])
        #expect(mergeVerdicts([:], cited) == ["h2": .unknown])
    }

    @Test func validatesToolCallArgumentsWithTheSameRules() throws {
        let summary = try summarize(facts, "2026-11-20")
        let args: JSONValue = ["verdicts": [["id": "q1", "verdict": "APPLIES", "facts": ["F33"]]]]
        #expect(validateJudgeReply(.tool(args: args), batch, summary).map(\.reason) == [.accepted, .missing])
        let numberId: JSONValue = [["id": 1, "verdict": "APPLIES", "facts": ["F33"]]]
        #expect(validateJudgeReply(.tool(args: numberId), batch, summary).map(\.reason) == [.schemaMismatch, .schemaMismatch])
    }
}
