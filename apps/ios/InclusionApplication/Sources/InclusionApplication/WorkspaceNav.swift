// The signed-in app's four top-level sections (mirror apps/web/src/ui/components/workspace/
// workspaceNav.ts): Today (the daily companion), Doors (the trials), Records and Circle. Each tab
// lands on its first screen; every other screen of the section is linked from that landing screen,
// so no screen is ever out of reach. Pure data: the App target maps each screen to its view.

/// A screen the workspace can open, named after the web route it mirrors.
public enum WorkspaceScreen: String, CaseIterable, Sendable {
    // Today
    case home, pulse, newResults, visits
    // Doors
    case results, browse, compare, doorCheck, crossroads, glossary
    // Records
    case records, facts, interview, timeline
    // Circle
    case circle, brief, people, privacy, settings

    /// Its name in the string catalog (Localizable.xcstrings).
    public var labelKey: String {
        switch self {
        case .home: "appNav_today"
        case .pulse: "pulse_nav"
        case .newResults: "inbox_nav"
        case .visits: "visitLoop_nav"
        case .results: "appNav_results"
        case .browse: "browse_nav"
        case .compare: "compare_nav"
        case .doorCheck: "appNav_doorCheck"
        case .crossroads: "crossroads_nav"
        case .glossary: "glossary_nav"
        case .records: "appNav_records"
        case .facts: "appNav_facts"
        case .interview: "shell_interview"
        case .timeline: "shell_timeline"
        case .circle: "hearth_nav"
        case .brief: "appNav_brief"
        case .people: "shell_people"
        case .privacy: "appNav_privacy"
        case .settings: "preferences_label"
        }
    }

    /// Its SF Symbol, matching the web's icon for the same item.
    public var systemImage: String {
        switch self {
        case .home: "sun.max"
        case .pulse: "waveform.path.ecg"
        case .newResults: "chart.line.uptrend.xyaxis"
        case .visits: "calendar"
        case .results: "flask"
        case .browse: "magnifyingglass"
        case .compare: "bookmark"
        case .doorCheck: "door.left.hand.open"
        case .crossroads: "signpost.right"
        case .glossary: "book"
        case .records: "doc.text"
        case .facts: "checklist"
        case .interview: "text.bubble"
        case .timeline: "point.topleft.down.to.point.bottomright.curvepath"
        case .circle: "heart.circle"
        case .brief: "stethoscope"
        case .people: "person.2"
        case .privacy: "lock.shield"
        case .settings: "gearshape"
        }
    }

    /// The section this screen belongs to.
    public var tab: WorkspaceTab {
        switch self {
        case .home, .pulse, .newResults, .visits: .today
        case .results, .browse, .compare, .doorCheck, .crossroads, .glossary: .doors
        case .records, .facts, .interview, .timeline: .records
        case .circle, .brief, .people, .privacy, .settings: .circle
        }
    }
}

/// The four tabs, in order along the tab bar.
public enum WorkspaceTab: String, CaseIterable, Sendable, Identifiable {
    case today, doors, records, circle

    public var id: String { rawValue }

    /// The tab's label in the string catalog.
    public var labelKey: String {
        switch self {
        case .today: "appNav_today"
        case .doors: "appNav_doors"
        case .records: "appNav_recordsTab"
        case .circle: "appNav_circle"
        }
    }

    /// The tab's SF Symbol (the web's sun, door, file and heart).
    public var systemImage: String {
        switch self {
        case .today: "sun.max"
        case .doors: "door.left.hand.open"
        case .records: "doc.text"
        case .circle: "heart.circle"
        }
    }

    /// The section's screens; the first is where the tab lands.
    public var screens: [WorkspaceScreen] { WorkspaceScreen.allCases.filter { $0.tab == self } }

    /// Where the tab lands.
    public var landing: WorkspaceScreen {
        switch self {
        case .today: .home
        case .doors: .results
        case .records: .records
        case .circle: .circle
        }
    }

    /// The section's other screens, each linked from the landing screen.
    public var links: [WorkspaceScreen] { screens.filter { $0 != landing } }
}
