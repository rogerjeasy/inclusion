// The signed-in workspace: four tabs (Today, Doors, Records, Circle) from WorkspaceTab, each in its
// own navigation stack and landing on its section's first screen, which links the section's other
// screens. Mirrors the web's TabBar and workspaceNav.ts. The Doors tab carries door news.
import InclusionApplication
import SwiftUI

struct Workspace: View {
    @Environment(PatientController.self) private var patient
    @Environment(AppModel.self) private var model
    @State private var tab: WorkspaceTab = .today
    var body: some View {
        if !patient.ready { ProgressView(t("app_loading")) } else {
            TabView(selection: $tab) {
                ForEach(WorkspaceTab.allCases) { section in
                    Tab(t(section.labelKey), systemImage: section.systemImage, value: section) {
                        NavigationStack { ScreenView(screen: section.landing) }
                    }
                    // Results Before the Call: how many trials changed after new results, until
                    // Doors is opened (a number, not a colour; VoiceOver also hears it announced).
                    .badge(section == .doors ? patient.resultsDoorNews.count : 0)
                }
            }
            .onChange(of: tab, initial: true) { _, now in if now == .doors { patient.resultsDoorsSeen() } }
            .onChange(of: patient.resultsDoorNews.count) { before, count in
                guard count > before else { return }
                if tab == .doors { patient.resultsDoorsSeen(); return }
                AccessibilityNotification.Announcement(doorNewsLabel(count)).post()
            }
            // PRV-08: where the AI runs, on every screen.
            .tabViewBottomAccessory { CapabilityBadge() }
            // A tap on a circle alert's notice: the Family circle, with the alert and Call the clinic.
            .onChange(of: model.openCircle, initial: true) { _, open in
                if open { tab = .circle; model.openCircle = false }
            }
        }
    }
}

/// "4 trials changed with your new results": what the Doors tab's badge means.
func doorNewsLabel(_ count: Int) -> String {
    count == 1 ? t("inbox_doorNews_one") : t("inbox_doorNews_other", ["count": count])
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
