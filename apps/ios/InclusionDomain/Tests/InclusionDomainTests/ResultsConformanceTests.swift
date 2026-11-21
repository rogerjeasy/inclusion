// Results Before the Call: runs the diff, trend and door-change sections of the shared vectors
// (packages/conformance/results/results.json, generated from the web) and compares every output tree.
import Foundation
import Testing

@testable import InclusionDomain

enum ResultsVectors {
    static let file = ConformanceFiles.repoRoot.appendingPathComponent("packages/conformance/results/results.json")
    static func load() throws -> [String: JSONValue] {
        guard case .object(let o) = try JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: file)) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return o
    }
    static func cases(_ section: String) throws -> [[String: JSONValue]] {
        (try load()[section]?.arrayValue ?? []).compactMap(\.objectValue)
    }
}

/// Encodes a Codable value the way JSON.stringify would, as a JSONValue tree.
func tree<T: Encodable>(_ value: T) throws -> JSONValue {
    try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(value))
}

func decodeValue<T: Decodable>(_ type: T.Type, _ v: JSONValue?) throws -> T {
    try JSONDecoder().decode(type, from: JSONEncoder().encode(v ?? .null))
}

@Suite struct ResultsConformanceTests {
    @Test func diffVectors() throws {
        let cases = try ResultsVectors.cases("diff")
        #expect(!cases.isEmpty)
        for c in cases {
            let held = try decodeValue(HeldResults.self, c["held"])
            let incoming = c["incoming"]?.objectValue ?? [:]
            let labs = try decodeValue([LabValue].self, incoming["labs"])
            let reports = try decodeValue([NarrativeReport].self, incoming["reports"])
            let actual = try tree(diffResults(held, labs: labs, reports: reports))
            #expect(actual == c["expect"], "\(c["id"]?.stringValue ?? "?"): \(canonicalJSON(actual))")
        }
    }

    @Test func trendVectors() throws {
        for c in try ResultsVectors.cases("trend") {
            let history = try decodeValue([LabValue].self, c["history"])
            let actual = try tree(trendOf(history, c["code"]?.stringValue ?? ""))
            #expect(actual == c["expect"], "\(c["id"]?.stringValue ?? "?"): \(canonicalJSON(actual))")
        }
    }

    @Test func doorVectors() throws {
        let cases = try ResultsVectors.cases("doors")
        #expect(cases.count >= 3)
        for c in cases {
            let persona = try ConformanceFiles.loadPersonaJSON(c["persona"]?.stringValue ?? "")
            var beforeJSON = persona
            for (k, v) in c["before"]?.objectValue ?? [:] { beforeJSON[k] = v }
            var afterJSON = beforeJSON
            for (k, v) in c["after"]?.objectValue ?? [:] { afterJSON[k] = v }
            let trials = try (c["trials"]?.arrayValue ?? []).compactMap(\.stringValue).map(ConformanceFiles.loadFixture)
            let profile = try decodeValue(LocationProfile.self, c["profile"])
            let input = ScreenInput(
                facts: factsFromJSON(beforeJSON), trials: trials, profile: profile, verdicts: [:],
                now: c["now"]?.stringValue ?? "")
            let changed = (c["changed"]?.arrayValue ?? []).compactMap(\.stringValue)
            let actual = try tree(resultDoorChanges(input, next: factsFromJSON(afterJSON), changed: changed))
            #expect(actual == c["expect"], "\(c["id"]?.stringValue ?? "?"): \(canonicalJSON(actual))")
        }
    }

    @Test func explainerPromptIsPublicOnly() {
        let p = PublicTestPrompt.make(testId: "cea", language: "fr")
        #expect(p?.text.contains("carcinoembryonic antigen (CEA)") == true)
        #expect(p?.text.contains("2039-6") == true)
        #expect(PublicTestPrompt.make(testId: "my CEA was 4.1", language: "en") == nil)
        #expect(cleanExplanation("**CEA** is a protein.") == nil)
        #expect(cleanExplanation("**CEA** is a protein some cancers make, measured in blood.")
            == "CEA is a protein some cancers make, measured in blood.")
    }
}
