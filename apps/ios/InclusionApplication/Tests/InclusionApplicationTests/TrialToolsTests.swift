import Foundation
import InclusionDomain
import Testing
@testable import InclusionApplication

@Suite struct TrialToolsTests {
    func burden(_ item: String, _ value: String) -> BurdenItem {
        try! JSONDecoder().decode(BurdenItem.self, from: Data("{\"item\":\"\(item)\",\"value\":\"\(value)\",\"span\":\"x\"}".utf8))
    }
    let review = try! JSONDecoder().decode(ProgramReview.self, from: Data(#"{"status":"AUTO"}"#.utf8))
    func site(_ lat: Double, _ lon: Double, _ status: SiteStatus = .recruiting) -> Site {
        Site(facility: "F", city: "Columbus", country: "United States", lat: lat, lon: lon, status: status)
    }
    func program(_ id: String, _ title: String, scope: [String] = ["BREAST"], phase: [Phase] = [.phase2], updated: String = "2026-10-01", burden: [BurdenItem] = [], sites: [Site]? = nil) -> CriteriaProgram {
        CriteriaProgram(nctId: id, compilerVersion: "t", sourceHash: "h", scope: scope, phase: phase, lastUpdated: updated, title: title, plainSummary: "s",
                        sites: sites ?? [site(40, -83)], hard: [], soft: [], burden: burden, review: review)
    }
    var programs: [CriteriaProgram] {[
        program("NCT00000001", "Pill for HER2-low breast cancer", phase: [.phase1, .phase2], updated: "2026-09-01",
                burden: [burden("PLACEBO", "NO"), burden("NEW_BIOPSY", "REQUIRED")]),
        program("NCT00000002", "Lung cancer vaccine", scope: ["NSCLC"], phase: [.phase3], updated: "2026-11-01",
                burden: [burden("NEW_BIOPSY", "NOT_REQUIRED")], sites: [site(42.34, -71.1), site(40, -83, .completed)]),
        program("NCT00000003", "Early study", phase: [.earlyPhase1], updated: "2025-01-01", sites: [site(37.76, -122.46)]),
    ]}
    func ids(_ xs: [BrowseItem]) -> [String] { xs.map(\.program.nctId) }

    @Test func browseFiltersAndSortsLikeTheWeb() {
        #expect(ids(browseTrials(programs, BrowseFilters(), near: nil)) == ["NCT00000002", "NCT00000001", "NCT00000003"])
        var f = BrowseFilters(); f.cancer = "NSCLC"
        #expect(ids(browseTrials(programs, f, near: nil)) == ["NCT00000002"])
        f = BrowseFilters(); f.phase = .phase1
        #expect(ids(browseTrials(programs, f, near: nil)) == ["NCT00000001", "NCT00000003"])
        f = BrowseFilters(); f.query = "HÉR2 pill"
        #expect(ids(browseTrials(programs, f, near: nil)) == ["NCT00000001"])
        f = BrowseFilters(); f.noPlacebo = true
        #expect(ids(browseTrials(programs, f, near: nil)) == ["NCT00000001"])
        f = BrowseFilters(); f.noNewBiopsy = true
        #expect(ids(browseTrials(programs, f, near: nil)) == ["NCT00000002"])
        let near = GeoPoint(lat: 40, lon: -83)
        f = BrowseFilters(); f.sort = .distance
        let byDistance = browseTrials(programs, f, near: near)
        #expect(ids(byDistance) == ["NCT00000001", "NCT00000002", "NCT00000003"])
        #expect(byDistance.first?.nearestKm == 0)
        f = BrowseFilters(); f.withinKm = 1500
        #expect(Set(ids(browseTrials(programs, f, near: near))) == ["NCT00000001", "NCT00000002"])
    }

    @Test func compareLinesUpTrialsAndCapsTheChoice() {
        let known = Dictionary(uniqueKeysWithValues: programs.map { ($0.nctId, $0) })
        #expect(pickCompare(["NCT00000002", "X", "NCT00000002", "NCT00000001"], known: known) == ["NCT00000002", "NCT00000001"])
        #expect(toggleCompare(["a", "b", "c"], "d") == ["a", "b", "c"])
        #expect(toggleCompare(["a", "b"], "a") == ["b"])
        let cols = compareColumns(["NCT00000001", "NCT00000003"], programs: known, results: nil, at: nil, today: "2026-11-15")
        #expect(cols.map(\.stale) == [false, true])
        #expect(cols[0].burden["PLACEBO"]?.value == "NO")
        #expect(cols.allSatisfy { $0.group == nil && $0.openFacts.isEmpty })
    }
}
