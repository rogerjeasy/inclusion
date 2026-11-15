// Translator, formatting and shared views. Every string comes from Localizable.xcstrings, generated
// from the web catalogs (nativeCatalogs.test.ts); {placeholders} are filled here, as on the web.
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

func formatNumber(_ n: Double) -> String { n.formatted(.number.precision(.fractionLength(0...2))) }

func formatDate(_ iso: String) -> String {
    let f = ISO8601DateFormatter()
    if iso.count > 10, let d = f.date(from: iso) ?? { f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f.date(from: iso) }() {
        return d.formatted(date: .abbreviated, time: .omitted)
    }
    f.formatOptions = [.withFullDate]
    return f.date(from: iso)?.formatted(date: .abbreviated, time: .omitted) ?? iso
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

enum Brand {
    static let primary = Color(light: 0x0B5C55, dark: 0x8ED6CC)
    static let warn = Color(light: 0xFFE2D3, dark: 0x6E2D08)
    static let info = Color(light: 0xCDEDE8, dark: 0x0B4F48)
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
    }
}

struct Synthetic: View { var body: some View { Banner(text: t("demo_banner"), tone: .warning) } }

struct GroupChip: View {
    let group: MatchGroup
    var body: some View {
        let icon = switch group { case .possibleMatch: "checkmark.circle.fill"; case .needsConversation: "questionmark.circle.fill"; case .notAMatch: "xmark.circle.fill" }
        Label(key("groups_\(group.rawValue)"), systemImage: icon).font(.caption.weight(.semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(group == .possibleMatch ? Brand.info : group == .needsConversation ? Brand.warn : Color.secondary.opacity(0.15), in: Capsule())
    }
}

struct Muted: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.callout).foregroundStyle(.secondary) }
}
