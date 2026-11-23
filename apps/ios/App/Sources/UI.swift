// Translator, formatting and shared views. Every string comes from Localizable.xcstrings, generated
// from the web catalogs (nativeCatalogs.test.ts); {placeholders} are filled here, as on the web.
// Accessibility baseline (UX-04): Dynamic Type everywhere (no fixed widths on text), 44 pt targets,
// status never by colour alone, VoiceOver labels on every control, and motion that respects Reduce
// Motion and the night theme.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

func t(_ key: String, _ params: [String: Any] = [:]) -> String {
    var s = Bundle.main.localizedString(forKey: key, value: key, table: "Localizable")
    for (k, v) in params { s = s.replacingOccurrences(of: "{\(k)}", with: "\(v)") }
    return s
}

/// A catalog key by name, or the fallback when the catalog has none.
func key(_ k: String, _ fallback: String? = nil) -> String {
    let s = Bundle.main.localizedString(forKey: k, value: "\u{0}", table: "Localizable")
    return s == "\u{0}" ? (fallback ?? k) : s
}

func factLabel(_ id: String) -> String { key("factLabels_\(id)", id) }

/// Where a fact came from, as the care team reads it in the brief (third person, not "your").
func briefSourceLabel(_ document: String) -> String {
    key("briefDocuments_\(document)", key("documents_\(document)", document))
}

func formatNumber(_ n: Double) -> String { n.formatted(.number.precision(.fractionLength(0...2))) }

func formatPercent(_ x: Double) -> String { x.formatted(.percent.precision(.fractionLength(0...1))) }

func isoDate(_ iso: String) -> Date? {
    let f = ISO8601DateFormatter()
    if iso.count > 10, let d = f.date(from: iso) ?? { f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f.date(from: iso) }() { return d }
    f.formatOptions = [.withFullDate]
    return f.date(from: String(iso.prefix(10)))
}

func formatDate(_ iso: String) -> String { isoDate(iso)?.formatted(date: .abbreviated, time: .omitted) ?? iso }

/// A local calendar date as the engine writes it (YYYY-MM-DD).
func isoDay(_ d: Date) -> String {
    let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}

func dayDate(_ iso: String?) -> Date? {
    guard let iso, let d = parseIsoDate(String(iso.prefix(10))) else { return nil }
    return Calendar.current.date(from: DateComponents(year: d.y, month: d.m, day: d.d))
}

func valueLabel(_ id: String, _ v: JSONValue) -> String {
    let def = FactCatalog.def(id)
    switch v {
    case .string(let s): return def?.kind == .date ? formatDate(s) : key("values_\(s)", s)
    case .number(let n): return formatNumber(n) + (def?.unit.map { " \($0)" } ?? "")
    case .bool(let b): return t(b ? "values_yes" : "values_no")
    case .array: return v.members.isEmpty ? t("values_NONE") : v.members.map { key("values_\($0)", $0) }.joined(separator: ", ")
    default: return "—"
    }
}

func groupName(_ g: MatchGroup?) -> String { g.map { key("groups_\($0.rawValue)") } ?? t("ios_amend_gone") }

enum Brand {
    static let primary = Color(light: 0x0B5C55, dark: 0x8ED6CC)
    static let warn = Color(light: 0xFFE2D3, dark: 0x6E2D08)
    static let info = Color(light: 0xCDEDE8, dark: 0x0B4F48)
    /// UX-05: the night theme's softer accent (AA on the dark background).
    static let nightTint = Color(light: 0x0B5C55, dark: 0xA9C4BE)
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self = Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

// MARK: - Night theme (UX-05)

private struct LowStimulationKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
    /// The night theme: dark, warm, dimmer and still.
    var lowStimulation: Bool {
        get { self[LowStimulationKey.self] }
        set { self[LowStimulationKey.self] = newValue }
    }
}

/// A warm, slightly dimming layer over the whole app at night (like a reading light). It never
/// takes touches and keeps text well above WCAG AA contrast.
struct NightFilter: View {
    var body: some View {
        Color(red: 0.25, green: 0.12, blue: 0.0).opacity(0.16)
            .blendMode(.multiply)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// Shown in the app switcher while the lock is on: nothing of the person's data.
struct PrivacyCover: View {
    var body: some View {
        ZStack {
            Rectangle().fill(.background).ignoresSafeArea()
            Image(systemName: "lock.fill").font(.largeTitle).foregroundStyle(Brand.primary)
        }
        .accessibilityHidden(true)
    }
}

// MARK: - Building blocks

struct Header: View {
    let eyebrow: String, title: String
    var lede: String? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(eyebrow.uppercased()).font(.caption.weight(.semibold)).foregroundStyle(Brand.primary)
            Text(title).font(.largeTitle.weight(.semibold)).accessibilityAddTraits(.isHeader)
            if let lede { Text(lede).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct Card<Content: View>: View {
    var title: String? = nil
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title { Text(title).font(.headline).accessibilityAddTraits(.isHeader) }
            content
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 16))
    }
}

enum Tone { case info, success, warning, error }

/// Status is never shown by colour alone: every banner has an icon and words.
struct Banner: View {
    let text: String
    var tone: Tone = .info
    var body: some View {
        let icon = switch tone { case .info: "info.circle.fill"; case .success: "checkmark.circle.fill"; case .warning: "questionmark.circle.fill"; case .error: "exclamationmark.triangle.fill" }
        Label(text, systemImage: icon)
            .font(.callout)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tone == .warning || tone == .error ? Brand.warn : Brand.info, in: RoundedRectangle(cornerRadius: 12))
            .accessibilityElement(children: .combine)
    }
}

/// A feature Remote Config switched off (OPS-05): a calm note, never an error.
struct TurnedOff: View {
    var body: some View { Banner(text: t("ios_config_off")) }
}

struct Synthetic: View { var body: some View { Banner(text: t("demo_banner"), tone: .warning) } }

struct GroupChip: View {
    let group: MatchGroup
    var body: some View {
        let icon = switch group { case .possibleMatch: "checkmark.circle.fill"; case .needsConversation: "questionmark.circle.fill"; case .notAMatch: "xmark.circle.fill" }
        Label(key("groups_\(group.rawValue)"), systemImage: icon).font(.caption.weight(.semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(group == .possibleMatch ? Brand.info : group == .needsConversation ? Brand.warn : Color.secondary.opacity(0.15), in: Capsule())
            .accessibilityElement(children: .combine)
    }
}

struct Muted: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.callout).foregroundStyle(.secondary) }
}

/// Buttons side by side when they fit, stacked when the text is large or long (no clipping at
/// 200% text or in German).
struct ButtonRow<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { content }
            VStack(alignment: .leading, spacing: 8) { content }
        }
    }
}

extension View {
    /// A tap target of at least 44 × 44 points (UX-04).
    func tapTarget() -> some View { frame(minWidth: 44, minHeight: 44).contentShape(Rectangle()) }
}

/// PRV-08: always visible. Says where trial questions are answered right now.
struct CapabilityBadge: View {
    @Environment(PatientController.self) private var patient
    @Environment(HearthController.self) private var hearth
    @State private var open = false
    var body: some View {
        // Hearth (PRV-14): rung 2, a family device's on-device AI, end to end encrypted.
        if hearth.usingFamily, let host = hearth.host {
            Button { open = true } label: {
                Label(t("hearth_badgeShort", ["name": host.name]), systemImage: "person.2.fill").font(.footnote.weight(.semibold)).padding(.horizontal, 12).tapTarget()
            }
            .buttonStyle(.plain)
            .accessibilityLabel(t("hearth_badge", ["name": host.name]))
            .accessibilityHint(t("hearth_badgeHint", ["name": host.name]))
            .sheet(isPresented: $open) { NavigationStack { HearthView() } }
        } else {
            localBadge
        }
    }

    @ViewBuilder private var localBadge: some View {
        let kind = patient.modelAvailability == .available ? "device" : patient.state.privacy == .CLOUD_BACKUP && !patient.isDemo && patient.settings.cloudBackupEnabled ? "cloud" : "rules"
        let icon = kind == "device" ? "iphone" : kind == "cloud" ? "cloud" : "checklist"
        Button { open = true } label: {
            Label(t("capability_\(kind)"), systemImage: icon).font(.footnote.weight(.semibold)).padding(.horizontal, 12).tapTarget()
        }
        .buttonStyle(.plain)
        .accessibilityLabel(t("capability_\(kind)"))
        .accessibilityHint(kind == "rules" ? t("ios_capability_rulesHint") : t("capability_\(kind)Hint"))
        .sheet(isPresented: $open) { NavigationStack { ModelReadinessView() } }
    }
}

/// A file for the share sheet (UIActivityViewController), e.g. the brief's PDF.
struct ActivityView: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: items, applicationActivities: nil) }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}

struct SharedFile: Identifiable { let id = UUID(); let url: URL }
