// The four top-level sections, as on the web (workspaceNav.test.ts): Today, Doors, Records and
// Circle, each landing on its first screen, with every screen in exactly one section.
import Testing
@testable import InclusionApplication

@Suite struct WorkspaceNavTests {
    @Test func fourTabsInTheWebsOrder() {
        #expect(WorkspaceTab.allCases.map(\.rawValue) == ["today", "doors", "records", "circle"])
        #expect(WorkspaceTab.allCases.map(\.labelKey) == ["appNav_today", "appNav_doors", "appNav_recordsTab", "appNav_circle"])
        #expect(WorkspaceTab.allCases.map(\.systemImage) == ["sun.max", "door.left.hand.open", "doc.text", "heart.circle"])
    }

    @Test func eachTabLandsOnItsFirstScreen() {
        #expect(WorkspaceTab.allCases.map(\.landing) == [.home, .results, .records, .circle])
        for tab in WorkspaceTab.allCases {
            #expect(tab.screens.first == tab.landing)
            #expect(tab.links == Array(tab.screens.dropFirst()))
        }
    }

    @Test func sectionsHoldTheirScreens() {
        #expect(WorkspaceTab.today.links == [.pulse, .newResults, .visits])
        #expect(WorkspaceTab.doors.links == [.browse, .compare, .doorCheck, .crossroads, .glossary])
        #expect(WorkspaceTab.records.links == [.facts, .interview, .timeline])
        #expect(WorkspaceTab.circle.links == [.brief, .people, .privacy, .settings])
    }

    @Test func everyScreenIsReachableFromExactlyOneTab() {
        let all = WorkspaceTab.allCases.flatMap(\.screens)
        #expect(all.count == WorkspaceScreen.allCases.count)
        #expect(Set(all) == Set(WorkspaceScreen.allCases))
        for screen in WorkspaceScreen.allCases { #expect(screen.tab.screens.contains(screen)) }
    }

    @Test func everyLabelExistsInEveryLanguage() {
        let keys = WorkspaceTab.allCases.map(\.labelKey) + WorkspaceScreen.allCases.map(\.labelKey) + ["appNav_tabsLabel"]
        var missing: [String] = []
        for k in keys {
            guard let langs = CopyTests.catalog[k] else { missing.append(k); continue }
            for l in ["en", "fr", "es", "de", "it"] where langs[l] == nil { missing.append("\(k) [\(l)]") }
        }
        #expect(missing == [])
    }
}
