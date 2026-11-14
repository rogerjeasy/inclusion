import Testing
@testable import InclusionDomain

private let NOW = "2026-11-20"

/// Every fact known, with the longest values its domain allows: the theoretical maximum.
private func worstCase() -> Facts {
    var facts: Facts = [:]
    for def in FactCatalog.ordered {
        // The first of the longest, like a stable sort by descending length.
        let longest = def.domain.reduce(nil as String?) { best, v in
            best.map { jsLength(v) > jsLength($0) ? v : $0 } ?? v
        } ?? "X"
        let value: JSONValue =
            switch def.kind {
            case .set: .array(def.domain.map(JSONValue.string))
            case .enum: .string(longest)
            case .boolean: true
            case .date: "1926-11-20"
            case .integer: .number(def.maximum ?? 999)
            case .number: .number((def.maximum ?? 999) - 0.1234)
            }
        let qualifier = def.qualifiers.reduce(nil as String?) { best, q in
            best.map { jsLength(q) > jsLength($0) ? q : $0 } ?? q
        }
        facts[def.id] = FactInput(
            value: value, observedAt: def.maxAgeMonths != nil ? "2026-09-21" : nil, complete: false,
            qualifier: qualifier)
    }
    return facts
}

@Suite struct SummaryTests {
    @Test(arguments: ["rosa", "daniel", "mei"])
    func fitsEachPersonaInTheTokenBudget(_ name: String) throws {
        let s = try summarize(try ConformanceFiles.loadPersona(name), NOW)
        #expect(estimateTokens(s.text) <= summaryTokenBudget)
    }

    @Test func fitsAHeavilyPretreatedPatientInTheBudget() throws {
        var heavy = worstCase()
        heavy["prior_therapy_classes"] = FactInput(
            value: [
                "PLATINUM", "TAXANE", "ANTHRACYCLINE", "ANTIMETABOLITE", "AROMATASE_INHIBITOR", "SERD", "CDK46_INHIBITOR",
                "PARP_INHIBITOR", "PI3K_AKT_MTOR_INHIBITOR", "ADC_TOPO1", "PD1_PDL1_INHIBITOR", "INVESTIGATIONAL",
            ])
        heavy["metastatic_sites"] = FactInput(value: ["BONE", "LIVER", "LUNG", "PLEURA", "BRAIN", "DISTANT_LYMPH_NODES"])
        heavy["conditions"] = FactInput(
            value: ["AUTOIMMUNE_DISEASE_ACTIVE", "INTERSTITIAL_LUNG_DISEASE", "CARDIAC_DISEASE_SIGNIFICANT"])
        heavy["allergies"] = FactInput(value: ["MONOCLONAL_ANTIBODY", "CONTRAST_MEDIA"])
        #expect(estimateTokens(try summarize(heavy, NOW).text) <= summaryTokenBudget)
    }

    @Test func keepsTheTheoreticalMaximumUnderTheHardCeiling() throws {
        #expect(estimateTokens(try summarize(worstCase(), NOW).text) <= summaryTokenCeiling)
    }

    @Test func hasOneLinePerFactInFixedOrder() throws {
        let s = try summarize([:], NOW)
        #expect(s.lines.map(\.label) == FactCatalog.ordered.map { "F\($0.n)" })
        #expect(s.lines.allSatisfy { $0.unknown && $0.text.hasSuffix("=UNKNOWN") })
        #expect(s.text == s.lines.map(\.text).joined(separator: "\n"))
    }

    @Test func neverContainsACalendarDate() throws {
        let s = try summarize(try ConformanceFiles.loadPersona("rosa"), NOW)
        #expect(s.text.firstMatch(of: /\d{4}-\d{2}-\d{2}/) == nil)
        #expect(s.text.contains("F10 months_since_diagnosis=32"))
        #expect(s.text.contains("F30 months_since_last_chemotherapy=1"))
        #expect(!s.text.contains("diagnosis_date"))
    }

    @Test func dropsQualifiersThatAreNotOnTheClosedList() throws {
        let s = try summarize(["her2_status": FactInput(value: "LOW", qualifier: "Report by Dr Smith, MRN 12345")], NOW)
        #expect(s.text.contains("F13 her2_status=LOW\n"))
        #expect(!s.text.contains("Smith"))
        let ok = try summarize(["her2_status": FactInput(value: "LOW", qualifier: "IHC 1+")], NOW)
        #expect(ok.text.contains("F13 her2_status=LOW (IHC 1+)\n"))
    }

    @Test func ignoresFieldsOutsideFactsOnc1() throws {
        let s = try summarize(["name": FactInput(value: "Rosa Diaz"), "zip": FactInput(value: "43210")], NOW)
        #expect(!s.text.contains("Rosa"))
        #expect(!s.text.contains("43210"))
    }

    @Test func marksIncompleteListsEmptyConfirmedListsAndLabAge() throws {
        let s = try summarize(
            [
                "conditions": FactInput(value: [], complete: true),
                "metastatic_sites": FactInput(value: ["BONE"]),
                "anc": FactInput(value: 1.75, observedAt: "2026-09-01"),
                "ecog": FactInput(value: 1, observedAt: "2026-10-20"),
                "allergies": FactInput(value: []),
            ], NOW)
        #expect(s.text.contains("F43 conditions=NONE"))
        #expect(s.text.contains("F7 metastatic_sites=BONE (incomplete list)"))
        #expect(s.text.contains("F35 anc=1.75 (2 months old)"))
        #expect(s.text.contains("F33 ecog=1 (1 month old)"))
        #expect(s.text.contains("F44 allergies=UNKNOWN"))
    }

    @Test func showsAFutureDateAsUnknown() throws {
        let s = try summarize(["diagnosis_date": FactInput(value: "2027-01-01")], NOW)
        #expect(s.text.contains("F10 months_since_diagnosis=UNKNOWN"))
        #expect(s.lines[9].unknown)
    }

    @Test func isDeterministic() throws {
        let f = try ConformanceFiles.loadPersona("daniel")
        #expect(try summarize(f, NOW).text == (try summarize(f, NOW).text))
    }

    @Test func rejectsABadDate() {
        #expect(throws: EngineInputError.self) { try summarize([:], "2026-02-30") }
    }

    @Test(arguments: [
        (2.0, "2"), (1.5, "1.5"), (0.1 + 0.2, "0.3"), (11.40001, "11.4"), (1.23456, "1.2346"), (54.0, "54"),
        (1.03125, "1.0313"), (-1.03125, "-1.0313"), (2.5e-5, "0"), (5e-5, "0.0001"), (-0.00001, "0"), (-0.0, "0"),
        (0.00005, "0.0001"), (1.00005, "1.0001"), (0.99995, "1"), (8.00025, "8.0002"), (-8.00025, "-8.0002"),
        (0.12345, "0.1235"), (123456.78905, "123456.7891"), (-2.0, "-2"), (1e20, "100000000000000000000"),
        (1e21, "1e+21"), (9_007_199_254_740_993.0, "9007199254740992"), (1_152_921_504_606_846_976.0, "1152921504606847000"), (5e-324, "0"), (0.6, "0.6"), (2.1, "2.1"),
    ] as [(Double, String)])
    func formatsNumbersIdenticallyOnEveryPlatform(_ n: Double, _ expected: String) {
        #expect(formatNumber(n) == expected)
    }

    @Test func estimatesTokensFromUTF8Bytes() {
        #expect(estimateTokens("") == 0)
        #expect(estimateTokens("abc") == 1)
        #expect(estimateTokens("abcd") == 2)
        #expect(estimateTokens("≥") == 1)  // 3 bytes
        #expect(estimateTokens("F1 age_years=54") == 5)
    }
}
