// Loads the shared conformance-1 files (packages/conformance) from the repository checkout.
import Foundation
@testable import InclusionDomain

enum ConformanceFiles {
    /// The repository root, found by walking up from this file to `packages/conformance`.
    static let repoRoot: URL = {
        var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while dir.path != "/" {
            if FileManager.default.fileExists(atPath: dir.appendingPathComponent("packages/conformance/vectors").path) {
                return dir
            }
            dir = dir.deletingLastPathComponent()
        }
        fatalError("packages/conformance not found above \(#filePath)")
    }()

    static let vectorsDir = repoRoot.appendingPathComponent("packages/conformance/vectors")
    static let fixturesDir = repoRoot.appendingPathComponent("packages/conformance/fixtures")

    static func jsonFiles(in dir: URL) -> [String] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        return names.filter { $0.hasSuffix(".json") }.sorted { compareText($0, $1) < 0 }
    }

    static var vectorFiles: [String] { jsonFiles(in: vectorsDir) }
    static var fixtureFiles: [String] { jsonFiles(in: fixturesDir) }

    static func decode<T: Decodable>(_ type: T.Type, _ url: URL) throws -> T {
        try JSONDecoder().decode(type, from: Data(contentsOf: url))
    }

    static func loadVector(_ name: String) throws -> ConformanceVector {
        try decode(ConformanceVector.self, vectorsDir.appendingPathComponent(name))
    }

    static func loadFixture(_ name: String) throws -> CriteriaProgram {
        try decode(CriteriaProgram.self, fixturesDir.appendingPathComponent(name))
    }

    static func loadAllFixtures() throws -> [CriteriaProgram] {
        try fixtureFiles.map(loadFixture)
    }

    /// A persona's raw facts object (fixtures/personas/{name}.json).
    static func loadPersonaJSON(_ name: String) throws -> [String: JSONValue] {
        struct Persona: Decodable { let facts: [String: JSONValue] }
        return try decode(Persona.self, fixturesDir.appendingPathComponent("personas/\(name).json")).facts
    }

    static func loadPersona(_ name: String) throws -> Facts {
        factsFromJSON(try loadPersonaJSON(name))
    }
}

/// One conformance-1 vector (the `Vector` interface in packages/conformance/src/index.ts).
struct ConformanceVector: Decodable, Sendable {
    struct Config: Decodable, Sendable {
        let shortlistSize: Int?
        let batchSize: Int?
    }

    let id: String
    let description: String
    let now: String
    let facts: [String: JSONValue]?
    let persona: String?
    /// Merged over the persona's facts; a JSON null removes that fact.
    let factsPatch: [String: JSONValue]?
    let profile: LocationProfile?
    let trials: [String]
    let verdicts: Verdicts?
    let config: Config?
    /// Replies for the planned judge batches, in order.
    let judgeReplies: [JudgeReply]?
    let doorCheckPlan: TreatmentPlan?
    /// Crossroads paths, simulated against the screening after the judge round.
    let crossroadsPaths: [CrossroadsPath]?
    let crossroadsStopMonths: Double?
    let expect: [String: JSONValue]
}

/// Compact JSON with sorted keys, for readable failure messages.
func canonicalJSON(_ v: JSONValue?) -> String {
    guard let v else { return "<absent>" }
    switch v {
    case .null: return "null"
    case .bool(let b): return b ? "true" : "false"
    case .number(let n): return "\(n)"
    case .string(let s): return "\"\(s)\""
    case .array(let a): return "[" + a.map(canonicalJSON).joined(separator: ",") + "]"
    case .object(let o):
        let keys = o.keys.sorted { compareText($0, $1) < 0 }
        return "{" + keys.map { "\"\($0)\":\(canonicalJSON(o[$0]))" }.joined(separator: ",") + "}"
    }
}

/// Jest's `toMatchObject`: every key of `expected` matches recursively; arrays match element-wise
/// with the same length; anything else must be equal.
func matchesSubset(_ actual: JSONValue?, _ expected: JSONValue) -> Bool {
    switch expected {
    case .object(let e):
        guard case .object(let a)? = actual else { return false }
        return e.allSatisfy { key, value in matchesSubset(a[key], value) }
    case .array(let e):
        guard case .array(let a)? = actual, a.count == e.count else { return false }
        return zip(a, e).allSatisfy { matchesSubset($0, $1) }
    default:
        return actual == expected
    }
}
