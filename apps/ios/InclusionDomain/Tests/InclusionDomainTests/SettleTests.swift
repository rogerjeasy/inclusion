// The soft-question settler, case for case with apps/web/src/domain/engine/settle.test.ts.
import Testing
@testable import InclusionDomain

private let now = "2026-11-20"
private let seen = "2026-11-01"

/// Rosa-like confirmed facts, every lab fresh.
private let base: Facts = [
    "age_years": FactInput(value: 47),
    "ecog": FactInput(value: 1, observedAt: seen),
    "anc": FactInput(value: 2.1, observedAt: seen),
    "platelets": FactInput(value: 210, observedAt: seen),
    "hemoglobin": FactInput(value: 11.4, observedAt: seen),
    "creatinine_clearance": FactInput(value: 88, observedAt: seen),
    "estimated_gfr": FactInput(value: 70, observedAt: seen),
    "bilirubin_x_uln": FactInput(value: 0.6, observedAt: seen),
    "ast_x_uln": FactInput(value: 0.9, observedAt: seen),
    "alt_x_uln": FactInput(value: 0.8, observedAt: seen),
    "lvef_percent": FactInput(value: 55, observedAt: seen),
]

private let allFacts = Array(base.keys)

private func withFacts(_ patch: [String: Double]) -> Facts {
    var out = base
    for (k, v) in patch { out[k]?.value = .number(v) }
    return out
}

private func settle(_ q: String, _ patch: [String: Double] = [:], _ factIds: [String] = allFacts) -> Verdict? {
    settleSoftQuestion(q, factIds, withFacts(patch), now)
}

private let A: Verdict? = .applies
private let D: Verdict? = .doesNotApply
private let N: Verdict? = nil

private func byEcog(_ q: String, _ grades: [Double] = [0, 1, 2, 3, 4]) -> [Verdict?] {
    grades.map { settle(q, ["ecog": $0]) }
}

@Suite struct SettleRegressionTests {
    let q = "The patient has an ECOG performance status of 0-2, or a Lansky or Karnofsky performance status of at least 50%."

    @Test func settlesItAsAppliesFromEcog1WithNoModel() {
        #expect(settleSoftQuestion(q, ["ecog"], base, now) == .applies)
    }

    @Test func leavesItToTheModelWhenEcogFailsAndTheOtherSideCannotBeRead() {
        #expect(settle(q, ["ecog": 3]) == nil)
    }

    @Test func neverReadsAMissingStaleOrUnlistedFact() {
        var noEcog = base
        noEcog["ecog"] = nil
        #expect(settleSoftQuestion(q, ["ecog"], noEcog, now) == nil)
        var stale = base
        stale["ecog"] = FactInput(value: 1, observedAt: "2026-01-01")
        #expect(settleSoftQuestion(q, ["ecog"], stale, now) == nil)
        #expect(settleSoftQuestion(q, ["age_years"], base, now) == nil)
        #expect(settleSoftQuestion(q, ["ecog"], base, "not a date") == nil)
    }
}

@Suite struct SettleEcogTests {
    // Expected verdict for ECOG 0, 1, 2, 3, 4.
    static let cases: [(String, [Verdict?])] = [
        ("The patient has an ECOG performance status of 0-1.", [A, A, D, D, D]),
        ("The patient has an ECOG performance status of 0 to 2.", [A, A, A, D, D]),
        ("The patient has an ECOG performance status of 0 or 1.", [A, A, D, D, D]),
        ("The patient has an ECOG performance status of 0, 1, or 2.", [A, A, A, D, D]),
        ("The patient has an ECOG performance status ≤ 1.", [A, A, D, D, D]),
        ("The patient has an ECOG performance status of 2 or less.", [A, A, A, D, D]),
        ("The patient's ECOG performance status is 0 or 1.", [A, A, D, D, D]),
        ("ECOG performance status of 0-2.", [A, A, A, D, D]),
        ("The patient has an ECOG/WHO performance status of 0 or 1.", [A, A, D, D, D]),
        ("The patient has an ECOG performance status of 2.", [D, D, A, D, D]),
    ]

    @Test(arguments: cases.indices)
    func ecog(_ i: Int) {
        let (q, expected) = Self.cases[i]
        #expect(byEcog(q) == expected, "\(q)")
    }
}

@Suite struct SettleKarnofskyTests {
    // ECOG 0 → KPS 90–100, 1 → 70–90, 2 → 50–70, 3 → 30–50, 4 → 10–30: settled only when the whole
    // band agrees.
    static let cases: [(String, [Verdict?])] = [
        ("The patient has a Karnofsky performance status of at least 70.", [A, A, N, D, D]),
        ("The patient has a Karnofsky Performance Status (KPS) of 60 or higher.", [A, A, N, D, D]),
        ("The patient has a Karnofsky performance status of 80% or greater.", [A, N, D, D, D]),
        ("The patient has a KPS >= 50%.", [A, A, A, N, D]),
        ("The patient has a Karnofsky Performance Status >= 70% or ECOG performance status of 0-2.", [A, A, A, D, D]),
        (
            "The patient has an ECOG performance status of 0, 1, or 2, or a Karnofsky performance status above 60.",
            [A, A, A, D, D]
        ),
        ("The patient has a Lansky performance status of at least 50%.", [N, N, N, N, N]),
    ]

    @Test(arguments: cases.indices)
    func karnofsky(_ i: Int) {
        let (q, expected) = Self.cases[i]
        #expect(byEcog(q) == expected, "\(q)")
    }
}

@Suite struct SettleEitherOrTests {
    @Test func aSatisfiedSideSettlesTheSentenceAFailedSideNextToUnreadableTextDoesNot() {
        let q = "The patient has an ECOG performance status of 0 or 1, or ECOG 2 considered upon discussion with the Sponsor Medical Monitor."
        #expect(byEcog(q, [0, 1, 2, 3]) == [A, A, N, N])
    }

    @Test func readsOrInParenthesesAsTheOtherSide() {
        let q = "The patient has AST and ALT <= 3 x ULN (or <= 5 x ULN if liver metastases are present)."
        #expect(settle(q) == .applies)
        #expect(settle(q, ["ast_x_uln": 4]) == nil)
        #expect(settle(q, ["ast_x_uln": 6]) == nil)
    }

    @Test func readsACommaOrWithAConditionAndGilbertsSyndrome() {
        #expect(settle("The patient has AST <= 1.5 x ULN, or <= 3 x ULN if liver metastases are present.") == .applies)
        let gilbert = "The patient has serum bilirubin <= 1.5 x ULN, or has confirmed Gilbert's syndrome."
        #expect(settle(gilbert) == .applies)
        #expect(settle(gilbert, ["bilirubin_x_uln": 2]) == nil)
    }

    @Test func settlesAReadableSecondSideAfterAnUnreadableFirstSide() {
        let q = "The patient has serum creatinine <= 1.5 x ULN or creatinine clearance >= 60 mL/min."
        #expect(settle(q) == .applies)
        #expect(settle(q, ["creatinine_clearance": 50]) == nil)
    }

    @Test func neverSplitsAValueList() {
        let q = "The patient has an ECOG performance status of 0 or 1 with no deterioration over the previous 2 weeks."
        #expect(byEcog(q, [0, 1, 3]) == [N, N, N])
    }

    @Test func refusesASideThatMayBeStricterOrScopeOverTheSentence() {
        #expect(settle("The patient has an ECOG performance status of 0 to 2 (or meets the arm-specific modification).") == nil)
        #expect(settle("The patient is at least 18 years old (or at least 20 where required locally).") == nil)
        #expect(
            settle("The patient has an ECOG performance status of 0-1, or 2 for cohort B, and adequate organ function.") == nil)
    }
}

@Suite struct SettleLabTests {
    static let cases: [(String, [String: Double], Verdict?)] = [
        ("The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.", [:], A),
        ("The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.", ["anc": 1.5], A),
        ("The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.", ["anc": 1.2], D),
        ("The patient has ANC > 1.5 x 10^9/L.", ["anc": 1.5], D),
        ("The patient has ANC ≥ 1.5 × 10⁹/L.", ["anc": 1.5], A),
        ("The patient has a platelet count >= 100,000/mm3.", [:], A),
        ("The patient has a platelet count >= 100,000/mm3.", ["platelets": 80], D),
        ("The patient has a platelet count >= 100 x 10^3/µL.", ["platelets": 80], D),
        ("The patient has a platelet count >= 75,000 cells/mm3 (75 x 10^9/L).", [:], A),
        ("The patient has a platelet count >= 75,000 cells/mm3 (100 x 10^9/L).", [:], N),
        ("The patient has hemoglobin at least 90 g/L (9.0 g/dL).", [:], A),
        ("The patient has hemoglobin at least 90 g/L (9.0 g/dL).", ["hemoglobin": 8.5], D),
        ("Hemoglobin is >= 9 g/dL.", ["hemoglobin": 9], A),
        ("Both ALT and AST are <= 3 x ULN.", [:], A),
        ("Both ALT and AST are <= 3 x ULN.", ["ast_x_uln": 4], D),
        ("The patient has serum ALT and AST less than or equal to 5.0 times the upper limit of normal (ULN).", [:], A),
        ("The patient's AST and ALT are both <= 2.5 x institutional ULN.", [:], A),
        ("The patient has AST (SGOT) <= 2.5 x ULN and ALT (SGPT) <= 2.5 x ULN.", ["alt_x_uln": 3], D),
        ("The patient has ALT and AST <3 x ULN and total serum bilirubin <1.5 x ULN.", [:], A),
        ("The patient has ALT and AST <3 x ULN and total serum bilirubin <1.5 x ULN.", ["bilirubin_x_uln": 2], D),
        // "AST or ALT" reads either way, so it is settled only when both agree.
        ("AST or ALT is greater than 3 x institutional ULN.", [:], D),
        ("AST or ALT is greater than 3 x institutional ULN.", ["ast_x_uln": 4], N),
        ("AST or ALT is greater than 3 x institutional ULN.", ["ast_x_uln": 4, "alt_x_uln": 5], A),
        ("The patient's creatinine clearance is greater than 60 mL/min.", [:], A),
        ("The patient's creatinine clearance is greater than 60 mL/min.", ["creatinine_clearance": 50], D),
        ("The patient has an estimated GFR >= 30 mL/min/1.73 m².", [:], A),
        ("The patient has an LVEF of at least 50%.", [:], A),
        ("The patient has a left ventricular ejection fraction (LVEF) < 50%.", [:], D),
    ]

    @Test(arguments: cases.indices)
    func lab(_ i: Int) {
        let (q, patch, expected) = Self.cases[i]
        #expect(settle(q, patch) == expected, "\(q) \(patch)")
    }
}

@Suite struct SettleAgeTests {
    static let cases: [(String, Double, Verdict?)] = [
        ("The patient is at least 18 years old.", 47, A),
        ("The patient is at least 18 years old.", 17, D),
        ("The patient is 18 years of age or older.", 18, A),
        ("The patient is 18 to 65 years old.", 65, A),
        ("The patient is 18 to 65 years old.", 70, D),
        ("The patient is between 18 and 75 years of age.", 47, A),
        ("The patient is younger than 18 years old.", 17, A),
        // Completed years: at 18 the patient may or may not be older than 18.
        ("The patient is older than 18 years.", 18, N),
        ("The patient is older than 18 years.", 19, A),
        ("The patient is older than 18 years.", 17, D),
        (
            "The patient is at least 18 years of age, or 12 to 17 years of age with Safety Review Committee approval.",
            47, A
        ),
        (
            "The patient is at least 18 years of age, or 12 to 17 years of age with Safety Review Committee approval.",
            10, N
        ),
    ]

    @Test(arguments: cases.indices)
    func age(_ i: Int) {
        let (q, age, expected) = Self.cases[i]
        #expect(settle(q, ["age_years": age]) == expected, "\(q) (age \(age))")
    }
}

@Suite struct SettleLeftToTheModelTests {
    static let open = [
        // Qualifiers.
        "The patient has an ANC > 1000/mm^3 (1.0 x 10^9/L) without the support of filgrastim.",
        "The patient has a hemoglobin level > 8.0 g/dL (transfusion allowed).",
        "Hemoglobin is at least 9.0 g/dL without a blood transfusion in the past 7 days.",
        "The patient has a platelet count >= 100 x 10^9/L without platelet transfusion.",
        "The patient has a leukocyte count of at least 3,000/mcL within 14 days of enrollment.",
        "The patient has AST and ALT levels <= 2.5x the institutional upper limit of normal for age.",
        "The patient has an estimated GFR of at least 50 mL/min by the CKD-EPI equation.",
        "The patient has adequate organ function as defined in the protocol.",
        // Conditions.
        "The patient has an ECOG performance status of 0-2 (if age >= 16) or a Lansky score of >= 50% (if age < 16).",
        "If enrolling in the ET Combination arms, the patient has an ECOG performance status of 0 or 1.",
        "The patient has an ECOG Performance Status of 0 to 1 for Part A, or 0 to 2 for Parts B and C.",
        "The patient is aged >= 18 years (>= 20 years in Japan, >= 19 years in South Korea).",
        // Units that do not map exactly, or measures the catalog does not hold.
        "The patient has total bilirubin <= 2.0 mg/dL.",
        "The patient has hemoglobin >= 5.6 mmol/L.",
        "Creatinine clearance is > 50 mL/min/1.73 m2.",
        "The patient has an estimated glomerular filtration rate (eGFR) >= 30 mL/min.",
        "The patient has a white blood cell (WBC) count >= 2500/mm^3.",
        "The patient has a platelet count >= 100,000.",
        "The patient has a creatinine clearance or estimated GFR of at least 60 mL/min.",
        // Conjunctions with something no template reads.
        "The patient has an ECOG performance status of 0 or 1 and a life expectancy of at least 12 weeks.",
        // Negations, and sentences that only look numeric.
        "The patient does not have an ECOG performance status of 3 or 4.",
        "The patient is a woman aged 18 years or older.",
        "The patient was between 40 and 85 years old at diagnosis.",
        "The patient weighs at least 35 kg (about 77 lbs).",
        "The patient has had cancer for at least 5 years.",
        "Does the patient have adequate cardiac function (LVEF of 50% or more)?",
    ]

    @Test(arguments: open)
    func leftToTheModel(_ q: String) {
        #expect(byEcog(q, [0, 1, 3]) == [N, N, N], "\(q)")
    }
}

@Suite struct SettleQuestionsTests {
    static let ecogQ = "The patient has an ECOG performance status of 0 or 1."

    private func soft(_ qhash: String, _ question: String, _ facts: [String]) -> SoftQuestion {
        SoftQuestion(
            id: qhash, kind: .inclusion, span: question, question: question, plainQuestion: question, facts: facts,
            qhash: qhash)
    }

    private func program(_ nctId: String, _ qs: [SoftQuestion]) throws -> CriteriaProgram {
        try ConformanceFiles.loadFixture("NCT99000001.json").with(nctId: nctId, hard: [], soft: qs)
    }

    @Test func fillsQuestionsWithNoVerdictOrAModelsUnknownAndNeverReplacesARealAnswer() throws {
        let trials = [
            try program(
                "NCT1", [soft("q-ecog", Self.ecogQ, ["ecog"]), soft("q-open", "The patient has ILD.", ["conditions"])]),
            try program("NCT2", [soft("q-cached", Self.ecogQ, ["ecog"]), soft("q-unknown", Self.ecogQ, ["ecog"])]),
        ]
        let cached: Verdicts = ["q-cached": .doesNotApply, "q-unknown": .unknown]
        #expect(
            settleVerdicts(trials, base, cached, now)
                == ["q-ecog": .applies, "q-cached": .doesNotApply, "q-unknown": .applies])
        #expect(settleQuestions(trials, base, cached, now) == ["q-ecog": .applies, "q-unknown": .applies])
    }

    @Test func readsTheUnionOfTheFactsEveryTrialListsForASharedQuestion() throws {
        let trials = [
            try program("NCT1", [soft("q", Self.ecogQ, [])]),
            try program("NCT2", [soft("q", Self.ecogQ, ["ecog"])]),
        ]
        #expect(settleQuestions(trials, base, [:], now) == ["q": .applies])
        #expect(settleQuestions([trials[0]], base, [:], now) == [:])
    }
}

@Suite struct JSRegExpTests {
    @Test func translatesJavaScriptOnlyMeanings() {
        // `\b` and `\w` are ASCII: "é" is not a word character in JavaScript.
        #expect(JSRegExp(#"\bno\b"#).test("éno"))
        #expect(!JSRegExp(#"^\w$"#).test("é"))
        // `$` is the end of input only; `.` excludes only JavaScript's line terminators.
        #expect(!JSRegExp("a$").test("a\n"))
        #expect(JSRegExp("^a.b$").test("a\u{85}b"))
        // `\s` is ECMAScript whitespace (U+FEFF counts, U+0085 does not).
        #expect(JSRegExp(#"^\s$"#).test("\u{FEFF}"))
        #expect(!JSRegExp(#"^\s$"#).test("\u{85}"))
        // `\d` is ASCII only.
        #expect(!JSRegExp(#"^\d$"#).test("٣"))
    }
}
