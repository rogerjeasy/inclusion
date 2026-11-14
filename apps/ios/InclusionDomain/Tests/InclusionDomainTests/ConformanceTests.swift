// Runs every shared conformance vector (OPS-04). The TypeScript and Kotlin engines run the same files.
import Testing
@testable import InclusionDomain

@Suite struct ConformanceTests {
    static let vectorFiles = ConformanceFiles.vectorFiles

    @Test func hasVectorsAndFixturesToRun() throws {
        #expect(Self.vectorFiles.count > 0)
        #expect(try ConformanceFiles.loadAllFixtures().count == ConformanceFiles.fixtureFiles.count)
    }

    @Test func everyExpectationKeyIsProduced() throws {
        for file in Self.vectorFiles {
            let v = try ConformanceFiles.loadVector(file)
            let actual = try runVector(v)
            for key in v.expect.keys where key != "summaryMaxTokens" {
                #expect(actual[key] != nil, "\(v.id): the runner produces no \(key)")
            }
        }
    }

    @Test(arguments: vectorFiles)
    func vector(_ file: String) throws {
        let v = try ConformanceFiles.loadVector(file)
        let actual = try runVector(v)
        for key in v.expect.keys.sorted(by: { compareText($0, $1) < 0 }) {
            let expected = v.expect[key] ?? .null
            if key == "summaryMaxTokens" {
                let tokens = actual["summaryTokens"]?.finiteNumber ?? .infinity
                #expect(tokens <= (expected.finiteNumber ?? -1), "\(v.id) \(key): \(tokens)")
            } else if subsetKeys.contains(key) {
                #expect(
                    matchesSubset(actual[key], expected),
                    "\(v.id) \(key)\n  expected ⊆ \(canonicalJSON(expected))\n  actual    \(canonicalJSON(actual[key]))")
            } else {
                #expect(
                    actual[key] == expected,
                    "\(v.id) \(key)\n  expected \(canonicalJSON(expected))\n  actual   \(canonicalJSON(actual[key]))")
            }
        }
    }
}
