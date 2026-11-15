// Drug → therapy-class lookup (mirror apps/web/src/records/drugs.ts). The table is shared:
// packages/conformance/records/drugs.json.
import Foundation
import InclusionDomain

public struct DrugEntry: Sendable, Equatable {
    public let name: String
    public let rxcui: String?
    public let aliases: [String]
    /// prior_therapy_classes members, most specific first.
    public let classes: [String]
    public init(name: String, rxcui: String? = nil, aliases: [String] = [], classes: [String]) {
        self.name = name; self.rxcui = rxcui; self.aliases = aliases; self.classes = classes
    }
    private static let chemo: Set<String> = ["CHEMOTHERAPY", "PLATINUM", "TAXANE", "ANTHRACYCLINE", "ANTIMETABOLITE"]
    public var isChemotherapy: Bool { classes.contains { Self.chemo.contains($0) } }
    /// The most specific class, for Door Check (ADC_TOPO1 rather than ADC).
    public var primaryClass: String { classes.first ?? "OTHER_TARGETED" }
}

public final class DrugTable: Sendable {
    public let entries: [DrugEntry]
    private let byKey: [String: DrugEntry]
    private let keysByLength: [(String, Rx)]

    public init(_ entries: [DrugEntry]) {
        self.entries = entries
        // As the web's Map: a later entry replaces an earlier one, and keys keep insertion order.
        var m: [String: DrugEntry] = [:]
        var order: [String] = []
        func put(_ k: String, _ e: DrugEntry) { if m[k] == nil { order.append(k) }; m[k] = e }
        for e in entries {
            put(e.name, e)
            for a in e.aliases { put(a, e) }
            if let r = e.rxcui { put("rxcui:\(r)", e) }
        }
        byKey = m
        let names = order.filter { !$0.hasPrefix("rxcui:") }.enumerated()
            .sorted { $0.element.count != $1.element.count ? $0.element.count > $1.element.count : $0.offset < $1.offset }
            .map(\.element)
        keysByLength = names
            .map { ($0, Rx("(^|[^a-z0-9])" + NSRegularExpression.escapedPattern(for: $0) + "([^a-z0-9]|$)", caseInsensitive: false)) }
    }

    static func norm(_ s: String) -> String {
        Rx("\\s+").replace(s.lowercased().replacingOccurrences(of: "®", with: "").replacingOccurrences(of: "™", with: ""), with: " ").trimmingCharacters(in: .whitespaces)
    }

    /// Exact name, alias or RxCUI, else the longest whole-word name the text contains.
    public func find(_ text: String, rxcui: String? = nil) -> DrugEntry? {
        if let r = rxcui, let e = byKey["rxcui:\(r)"] { return e }
        let t = Self.norm(text)
        if t.isEmpty { return nil }
        if let e = byKey[t] { return e }
        for (k, re) in keysByLength where re.test(t) { return byKey[k] }
        return nil
    }

    public func search(_ text: String, limit: Int = 8) -> [DrugEntry] {
        let t = Self.norm(text)
        guard t.count >= 2 else { return [] }
        var out: [DrugEntry] = []
        for e in entries where ([e.name] + e.aliases).contains(where: { $0.hasPrefix(t) || $0.contains(" \(t)") }) {
            out.append(e)
            if out.count >= limit { break }
        }
        return out
    }

    public static func parse(_ json: String) -> DrugTable {
        let arr = RecordsJSON.parse(json)?.arrayValue ?? []
        return DrugTable(arr.compactMap { o in
            guard let name = o["name"]?.stringValue else { return nil }
            return DrugEntry(name: name, rxcui: o["rxcui"]?.stringValue, aliases: o["aliases"]?.members ?? [], classes: o["classes"]?.members ?? [])
        })
    }
}
