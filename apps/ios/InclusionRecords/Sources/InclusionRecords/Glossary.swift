// Plain-language glossary (UX-03), port of apps/web/src/application/glossary/glossary.ts. The term
// patterns are shared: packages/conformance/records/glossary.json, generated from the web module,
// with the expected splits every port must reproduce. Explanations come from the string catalog.
import Foundation
import InclusionDomain

public struct GlossarySegment: Sendable, Equatable {
    public let text: String
    /// Set when this segment is a glossary term.
    public let term: String?
    public init(text: String, term: String? = nil) { self.text = text; self.term = term }
}

public struct Glossary: @unchecked Sendable {
    private let terms: [(id: String, patterns: [NSRegularExpression])]
    public var ids: [String] { terms.map(\.id) }
    /// Every term with its compiled patterns, in order (the report glossary builds on them).
    public var entries: [(id: String, patterns: [NSRegularExpression])] { terms }

    private static let maxText = 20_000

    public init?(json: String) {
        guard let root = RecordsJSON.parse(json), let list = root["terms"]?.arrayValue else { return nil }
        var out: [(String, [NSRegularExpression])] = []
        for t in list {
            guard let id = t["id"]?.stringValue, let ps = t["patterns"]?.arrayValue else { return nil }
            var res: [NSRegularExpression] = []
            for p in ps {
                guard let src = p["source"]?.stringValue else { return nil }
                let ignore = { if case .bool(true)? = p["ignoreCase"] { return true } else { return false } }()
                guard let re = try? NSRegularExpression(pattern: src, options: ignore ? [.caseInsensitive] : []) else { return nil }
                res.append(re)
            }
            out.append((id, res))
        }
        terms = out
    }

    /// Splits text into plain runs and terms; the first mention of each term only, no overlaps.
    public func segments(_ text: String) -> [GlossarySegment] {
        if text.isEmpty { return [] }
        let full = text as NSString
        let source = full.length > Self.maxText ? full.substring(to: Self.maxText) as NSString : full
        var hits: [(start: Int, end: Int, term: String)] = []
        for (id, patterns) in terms {
            for re in patterns {
                for m in re.matches(in: source as String, range: NSRange(location: 0, length: source.length)) where m.range.length > 0 {
                    hits.append((m.range.location, m.range.location + m.range.length, id))
                }
            }
        }
        hits.sort { $0.start != $1.start ? $0.start < $1.start : $0.end > $1.end }
        var seen = Set<String>()
        var out: [GlossarySegment] = []
        var at = 0
        for h in hits {
            if h.start < at || seen.contains(h.term) { continue }
            if h.start > at { out.append(GlossarySegment(text: source.substring(with: NSRange(location: at, length: h.start - at)))) }
            out.append(GlossarySegment(text: source.substring(with: NSRange(location: h.start, length: h.end - h.start)), term: h.term))
            seen.insert(h.term)
            at = h.end
        }
        if at < full.length { out.append(GlossarySegment(text: full.substring(from: at))) }
        return out
    }
}
