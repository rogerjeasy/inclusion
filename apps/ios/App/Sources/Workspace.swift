// The signed-in workspace: four tabs (Today, Doors, Records, Circle) from WorkspaceTab, each in its
// own navigation stack and landing on its section's first screen, which links the section's other
// screens. Mirrors the web's TabBar and workspaceNav.ts.
import InclusionApplication
import SwiftUI

struct Workspace: View {
    @Environment(PatientController.self) private var patient
    @State private var tab: WorkspaceTab = .today
    var body: some View {
        if !patient.ready { ProgressView(t("app_loading")) } else {
            TabView(selection: $tab) {
                ForEach(WorkspaceTab.allCases) { section in
                    Tab(t(section.labelKey), systemImage: section.systemImage, value: section) {
                        NavigationStack { ScreenView(screen: section.landing) }
                    }
                }
            }
            // PRV-08: where the AI runs, on every screen.
            .tabViewBottomAccessory { CapabilityBadge() }
        }
    }
}

/// The view for each workspace screen.
struct ScreenView: View {
    let screen: WorkspaceScreen
    var body: some View {
        switch screen {
        case .home: HomeView()
        case .pulse: PulseView()
        case .newResults: NewResultsView()
        case .visits: VisitsView()
        case .results: ResultsView()
        case .browse: BrowseView()
        case .compare: SavedCompareView()
        case .doorCheck: DoorCheckView()
        case .crossroads: CrossroadsView()
        case .glossary: GlossaryView()
        case .records: RecordsView()
        case .facts: FactsView()
        case .interview: InterviewView()
        case .timeline: TimelineView()
        case .circle: HearthView()
        case .brief: BriefView()
        case .people: ProfilesView()
        case .privacy: PrivacyView()
        case .settings: SettingsView()
        }
    }
}

/// A link to one workspace screen, with its name and icon (New results also shows the unread count).
struct ScreenLink: View {
    @Environment(PatientController.self) private var patient
    let screen: WorkspaceScreen
    var body: some View {
        let unread = screen == .newResults && patient.resultsUnread > 0 ? " (\(patient.resultsUnread))" : ""
        NavigationLink { ScreenView(screen: screen) } label: { Label(t(screen.labelKey) + unread, systemImage: screen.systemImage) }
    }
}

/// A section's other screens, as buttons on its landing screen; `prominent` leads the row.
struct SectionLinks: View {
    let tab: WorkspaceTab
    var prominent: WorkspaceScreen?
    var body: some View {
        ButtonRow {
            ForEach(tab.links, id: \.self) { s in
                if s == prominent { ScreenLink(screen: s).buttonStyle(.borderedProminent).tapTarget() }
                else { ScreenLink(screen: s).buttonStyle(.bordered).tapTarget() }
            }
        }
    }
}
