import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

@Suite struct CrossroadsTests {
    let trials: [CriteriaProgram] = ["401", "402", "403", "404", "405"].map { n in
        try! JSONDecoder().decode(CriteriaProgram.self, from: Data(Files.text("fixtures/NCT99000\(n).json").utf8))
    }
    var input: ScreenInput {
        let persona = RecordsJSON.parse(Files.text("fixtures/personas/rosa.json"))?["facts"]?.objectValue ?? [:]
        return ScreenInput(facts: factsFromJSON(persona), trials: trials, profile: LocationProfile(lat: 39.96, lon: -83.0, radiusKm: 160),
                           verdicts: [:], now: "2026-11-20", shortlistSize: nil)
    }
    let specs = [
        PathSpec(kind: .therapy, therapyClass: "ADC_TOPO1", label: "Sacituzumab govitecan"),
        PathSpec(kind: .trial, nctId: "NCT99000401"),
        PathSpec(kind: .trialOnDate, nctId: "NCT99000405"),
        PathSpec(kind: .watch),
    ]
    func table() throws -> ComparisonTable {
        buildTable(try crossroads(input, toEnginePaths(specs), stopAfterMonths: 6), specs, Dictionary(uniqueKeysWithValues: trials.map { ($0.nctId, $0) }))
    }

    @Test func defaultsNeverPickATherapyOutsideADemoStory() throws {
        let results = try screen(input)
        let paths = defaultPaths(results, try eligibilityCalendar(input, results), therapy: nil)
        #expect(paths.map(\.kind) == [.therapy, .trial, .trialOnDate, .watch])
        #expect(paths[0].therapyClass == nil)
        #expect(!canCompare(paths))
    }

    @Test func aDemoOpensOnItsStorysTwoStandardOptions() throws {
        let results = try screen(input)
        let paths = defaultPaths(results, try eligibilityCalendar(input, results), therapy: demoTherapy["mei"], comparator: demoComparator["mei"])
        #expect(paths.map(\.kind) == [.therapy, .therapy, .trial, .watch])
        #expect(paths.map(\.therapyClass) == ["ADC_TOPO1", "ADC_OTHER", nil, nil])
        #expect(canCompare(paths))
        let closed = try crossroads(input, toEnginePaths(paths), stopAfterMonths: 6).paths.map(\.closed.count)
        #expect(closed[0] > closed[1])
        #expect(closed[3] == 0)
        // No comparator without the story's therapy, and only for a story that has one.
        #expect(defaultPaths(results, [], therapy: nil, comparator: demoComparator["rosa"]).filter { $0.kind == .therapy }.count == 1)
        #expect(demoComparator.keys.allSatisfy { demoTherapy[$0] != nil })
    }

    @Test func tableCellsMatchTheWeb() throws {
        let t = try table()
        #expect(t.columns[0].cell(.closed) == Cell(id: "A.closed", row: .closed, value: "3"))
        #expect(t.columns[1].cell(.travel).value == "297")
        #expect(t.columns[1].cell(.trip) == Cell(id: "B.trip", row: .trip, value: "208"))
        #expect(t.columns[0].cell(.trip).value == nil)
        #expect(t.columns[1].cell(.visits).value == "1.4")
        #expect(t.columns[3].cell(.after).value == "4")
    }

    @Test func narrativeKeepsOnlyCitedSentences() throws {
        let t = try table()
        let reply: JSONValue = ["sentences": [
            ["text": "Path A would close 3 of the 3 trials open today.", "cites": ["A.closed", "A.open"]],
            ["text": "Path D keeps 4 trials open after 6 months.", "cites": ["D.after"]],
            ["text": "Path B is the best choice.", "cites": ["B.closed"]],
            ["text": "Path C closes 9 trials.", "cites": ["C.closed"]],
            ["text": "A made-up cell.", "cites": ["Z.open"]],
        ]]
        #expect(validateNarrative(reply, t).map(\.text) == ["Path A would close 3 of the 3 trials open today.", "Path D keeps 4 trials open after 6 months."])
        #expect(narrativePrompt(t, language: "en").contains("A.closed (of those, trials that would close): 3"))
        let cells = cellIndex(t)
        #expect(templateSentences(t).allSatisfy { $0.cites.allSatisfy { cells[$0] != nil } })
    }

    @Test func scenariosAndBriefRoundTripAsTheWebsJSON() throws {
        let s = CrossroadsScenario(id: "s1", name: "After the scan", savedAt: "2026-11-20T10:00:00Z", stopAfterMonths: 6, paths: specs)
        #expect(parseScenarios(.array([scenarioJSON(s)])) == [s])
        let brief = keepDoorsOpen(try table(), createdAt: "2026-11-20T10:00:00Z")
        #expect(brief["paths"]?.arrayValue?.count == 4)
        var state = PatientState()
        state.crossroads = [s]
        state.crossroadsBrief = brief
        let back = PatientJSON.decode(PatientJSON.encode(state))
        #expect(back.crossroads == [s])
        #expect(back.crossroadsBrief == brief)
    }
}
