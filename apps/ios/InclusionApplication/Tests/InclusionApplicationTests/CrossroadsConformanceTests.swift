// Crossroads on iOS: the shared application vectors (packages/conformance/crossroads), generated
// from the web. The table's cells, the template paragraph, the Keep-doors-open brief JSON, the
// on-device summary validator and the Door Check hand-off must match the web exactly.
import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

private func str(_ j: JSONValue?, _ k: String) -> String? { j?[k]?.stringValue }

private func spec(_ j: JSONValue) -> PathSpec {
    PathSpec(kind: CrossroadsPathKind(rawValue: str(j, "kind") ?? "")!, therapyClass: str(j, "therapyClass"), nctId: str(j, "nctId"), label: str(j, "label"))
}

private func specJSON(_ s: PathSpec) -> JSONValue {
    var o: [String: JSONValue] = ["kind": .string(s.kind.rawValue)]
    if let v = s.therapyClass { o["therapyClass"] = .string(v) }
    if let v = s.nctId { o["nctId"] = .string(v) }
    if let v = s.label { o["label"] = .string(v) }
    return .object(o)
}

@Suite struct CrossroadsConformanceTests {
    let doc = RecordsJSON.parse(Files.text("crossroads/crossroads.json"))!
    var setup: JSONValue { doc["setup"]! }

    func table() throws -> ComparisonTable {
        let trials: [CriteriaProgram] = (setup["trials"]?.arrayValue ?? []).map { n in
            try! JSONDecoder().decode(CriteriaProgram.self, from: Data(Files.text("fixtures/\(n.stringValue!)").utf8))
        }
        let persona = RecordsJSON.parse(Files.text("fixtures/personas/\(str(setup, "persona")!).json"))?["facts"]?.objectValue ?? [:]
        let p = setup["profile"]!
        let input = ScreenInput(facts: factsFromJSON(persona), trials: trials,
                                profile: LocationProfile(lat: p["lat"]!.finiteNumber!, lon: p["lon"]!.finiteNumber!, radiusKm: p["radiusKm"]!.finiteNumber!),
                                verdicts: [:], now: str(setup, "now")!, shortlistSize: nil)
        let specs = (setup["paths"]?.arrayValue ?? []).map(spec)
        let months = setup["stopAfterMonths"]!.finiteNumber!
        return buildTable(try crossroads(input, toEnginePaths(specs), stopAfterMonths: months), specs,
                          Dictionary(uniqueKeysWithValues: trials.map { ($0.nctId, $0) }))
    }

    @Test func tableCellsMatchTheWeb() throws {
        let t = try table()
        #expect((doc["rows"]?.arrayValue ?? []).compactMap(\.stringValue) == CellRow.allCases.map(\.rawValue))
        var expected: [String: String?] = [:]
        for (k, v) in doc["cells"]?.objectValue ?? [:] { expected[k] = v.stringValue }
        var actual: [String: String?] = [:]
        for c in t.columns { for r in CellRow.allCases { let cell = c.cell(r); actual[cell.id] = cell.value } }
        #expect(actual == expected)
    }

    @Test func templateMatchesTheWeb() throws {
        let got = JSONValue.array(templateSentences(try table()).map { s in
            .object([
                "key": .string(s.key.replacingOccurrences(of: "_", with: ".")),
                "letter": .string(s.letter),
                "params": .object(s.params.mapValues { .number(Double($0)) }),
                "cites": .array(s.cites.map { .string($0) }),
            ])
        })
        #expect(got == doc["template"]!)
    }

    @Test func briefJSONMatchesTheWeb() throws {
        #expect(keepDoorsOpen(try table(), createdAt: str(setup, "createdAt")!) == doc["brief"]!)
    }

    @Test func summaryValidatorKeepsWhatTheWebKeeps() throws {
        let t = try table()
        #expect((doc["forbiddenWords"]?.arrayValue ?? []).compactMap(\.stringValue) == crossroadsForbiddenWords)
        for c in doc["narrative"]?.arrayValue ?? [] {
            let expected = (c["expect"]?.arrayValue ?? []).map { NarrativeSentence(text: str($0, "text")!, cites: ($0["cites"]?.arrayValue ?? []).compactMap(\.stringValue)) }
            #expect(validateNarrative(text: str(c, "reply")!, t) == expected, "\(str(c, "id") ?? "")")
        }
    }

    @Test func doorCheckHandOffMatchesTheWeb() {
        for c in doc["seed"]?.arrayValue ?? [] {
            let raw = c["raw"]
            let seed = raw?.objectValue != nil ? therapySeed(therapyClass: str(raw, "therapyClass"), label: str(raw, "label")) : nil
            let e = c["expect"]
            let expectedSeed = e?["seed"]?.objectValue != nil ? TherapySeed(therapyClass: str(e?["seed"], "therapyClass")!, label: str(e?["seed"], "label")!) : nil
            #expect(seed == expectedSeed, "\(str(c, "id") ?? "")")
            let paths = (c["paths"]?.arrayValue ?? []).map(spec)
            let got = seed.map { withTherapy(paths, $0) } ?? paths
            #expect(JSONValue.array(got.map(specJSON)) == e?["paths"], "\(str(c, "id") ?? "")")
        }
    }
}
