// Record models (mirror apps/web/src/records/facts.ts and the Kotlin :records module). Adapters,
// the FHIR mapper, the note reader and the Fact Forge live in this package. It never touches the
// network: everything it reads stays on the device.
import Foundation
import InclusionDomain

public enum FactStatus: String, Sendable { case CONFIRMED, EXTRACTED }

public enum FactMethod: String, Sendable { case DETERMINISTIC, DEVICE_MODEL, PATIENT, CARE_TEAM }

/// Where a value came from. A closed list, so every source can be named in every language.
public enum DocumentKind: String, Sendable, CaseIterable {
    case DEMOGRAPHICS, DIAGNOSIS, LAB_RESULT, PATHOLOGY_REPORT, IMAGING_REPORT, CLINICAL_NOTE
    case MEDICATION, PROCEDURE, ALLERGY, REPORT_PHOTO, INTAKE, MANUAL, CARE_TEAM, TREATMENT_TIMELINE
}

public struct FactSource: Sendable, Equatable {
    public var document: DocumentKind
    public var title: String?
    public var date: String?
    public var quote: String?
    public var ref: String?
    public init(document: DocumentKind, title: String? = nil, date: String? = nil, quote: String? = nil, ref: String? = nil) {
        self.document = document; self.title = title; self.date = date; self.quote = quote; self.ref = ref
    }
}

/// A proposed value for one fact, from one source.
public struct Candidate: Sendable, Equatable {
    public var id: String
    public var value: JSONValue
    public var method: FactMethod
    public var source: FactSource
    public var observedAt: String?
    /// Set facts: nil means the source says nothing about completeness.
    public var complete: Bool?
    public var qualifier: String?
    public init(id: String, value: JSONValue, method: FactMethod, source: FactSource, observedAt: String? = nil, complete: Bool? = nil, qualifier: String? = nil) {
        self.id = id; self.value = value; self.method = method; self.source = source
        self.observedAt = observedAt; self.complete = complete; self.qualifier = qualifier
    }
}

public struct ForgedFact: Sendable, Equatable {
    public var candidate: Candidate
    public var status: FactStatus
    /// Other values the records hold for this fact, most recent first.
    public var conflicts: [Candidate]
    public var updatedAt: String
    public var id: String { candidate.id }
    public var value: JSONValue { candidate.value }
    public var method: FactMethod { candidate.method }
    public var source: FactSource { candidate.source }
    public init(candidate: Candidate, status: FactStatus, conflicts: [Candidate] = [], updatedAt: String) {
        self.candidate = candidate; self.status = status; self.conflicts = conflicts; self.updatedAt = updatedAt
    }
}

public typealias FactStore = [String: ForgedFact]

/// A free-text document on the device: a FHIR DocumentReference, a report's text, or a paste.
public struct NoteDoc: Sendable, Equatable {
    public var text: String
    public var document: DocumentKind
    public var title: String?
    public var date: String?
    public var ref: String?
    public init(text: String, document: DocumentKind, title: String? = nil, date: String? = nil, ref: String? = nil) {
        self.text = text; self.document = document; self.title = title; self.date = date; self.ref = ref
    }
}

public extension JSONValue {
    /// The members of a set value, or empty for any other shape.
    var members: [String] { arrayValue?.compactMap(\.stringValue) ?? [] }
    static func set<S: Sequence>(_ m: S) -> JSONValue where S.Element == String { .array(m.map { .string($0) }) }
}

// MARK: - JSON (the web's shape)

public enum RecordsJSON {
    public static func source(_ s: FactSource) -> JSONValue {
        var o: [String: JSONValue] = ["document": .string(s.document.rawValue)]
        if let v = s.title { o["title"] = .string(v) }
        if let v = s.date { o["date"] = .string(v) }
        if let v = s.quote { o["quote"] = .string(v) }
        if let v = s.ref { o["ref"] = .string(v) }
        return .object(o)
    }

    public static func candidate(_ c: Candidate) -> JSONValue {
        var o: [String: JSONValue] = ["id": .string(c.id), "value": c.value, "method": .string(c.method.rawValue), "source": source(c.source)]
        if let v = c.observedAt { o["observedAt"] = .string(v) }
        if let v = c.complete { o["complete"] = .bool(v) }
        if let v = c.qualifier { o["qualifier"] = .string(v) }
        return .object(o)
    }

    public static func forged(_ f: ForgedFact) -> JSONValue {
        guard case .object(var o) = candidate(f.candidate) else { return .null }
        o["status"] = .string(f.status.rawValue)
        if !f.conflicts.isEmpty { o["conflicts"] = .array(f.conflicts.map(candidate)) }
        o["updatedAt"] = .string(f.updatedAt)
        return .object(o)
    }

    public static func store(_ s: FactStore) -> JSONValue { .object(s.mapValues(forged)) }

    public static func sourceOf(_ j: JSONValue?) -> FactSource {
        FactSource(document: DocumentKind(rawValue: j?["document"]?.stringValue ?? "") ?? .MANUAL,
                   title: j?["title"]?.stringValue, date: j?["date"]?.stringValue, quote: j?["quote"]?.stringValue, ref: j?["ref"]?.stringValue)
    }

    public static func candidateOf(_ j: JSONValue) -> Candidate? {
        guard let id = j["id"]?.stringValue else { return nil }
        var complete: Bool?
        if case .bool(let b)? = j["complete"] { complete = b }
        return Candidate(id: id, value: j["value"] ?? .null, method: FactMethod(rawValue: j["method"]?.stringValue ?? "") ?? .PATIENT,
                         source: sourceOf(j["source"]), observedAt: j["observedAt"]?.stringValue, complete: complete, qualifier: j["qualifier"]?.stringValue)
    }

    public static func forgedOf(_ j: JSONValue) -> ForgedFact? {
        guard let c = candidateOf(j) else { return nil }
        return ForgedFact(candidate: c, status: FactStatus(rawValue: j["status"]?.stringValue ?? "") ?? .EXTRACTED,
                          conflicts: j["conflicts"]?.arrayValue?.compactMap(candidateOf) ?? [], updatedAt: j["updatedAt"]?.stringValue ?? "")
    }

    public static func storeOf(_ j: JSONValue?) -> FactStore {
        (j?.objectValue ?? [:]).compactMapValues(forgedOf)
    }

    /// Compact JSON text with sorted keys (a stable comparable form, like the web's valueKey).
    public static func text(_ v: JSONValue) -> String {
        switch v {
        case .null: return "null"
        case .bool(let b): return b ? "true" : "false"
        case .number(let n): return jsNumber(n)
        case .string(let s): return "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
        case .array(let a): return "[" + a.map(text).joined(separator: ",") + "]"
        case .object(let o): return "{" + o.keys.sorted().map { text(.string($0)) + ":" + text(o[$0]!) }.joined(separator: ",") + "}"
        }
    }

    public static func parse(_ text: String) -> JSONValue? { try? JSONValue.parse(text) }
}

/// A JavaScript-style rendering of a number: 1 not 1.0.
func jsNumber(_ n: Double) -> String {
    if n.rounded() == n, abs(n) < 1e15 { return String(Int64(n)) }
    return String(n)
}

// MARK: - Regular expressions (the web's patterns, ICU syntax)

struct RMatch {
    let value: String
    let groups: [String?]
    let range: Range<String.Index>
    func g(_ i: Int) -> String? { i < groups.count ? groups[i] : nil }
    var quote: String { value.trimmingCharacters(in: .whitespacesAndNewlines) }
}

struct Rx: @unchecked Sendable {
    let re: NSRegularExpression
    init(_ pattern: String, caseInsensitive: Bool = true) {
        re = try! NSRegularExpression(pattern: pattern, options: caseInsensitive ? [.caseInsensitive] : [])
    }
    private func m(_ r: NSTextCheckingResult, _ s: String) -> RMatch {
        let groups = (0..<r.numberOfRanges).map { i -> String? in Range(r.range(at: i), in: s).map { String(s[$0]) } }
        let range = Range(r.range, in: s)!
        return RMatch(value: String(s[range]), groups: groups, range: range)
    }
    func all(_ s: String) -> [RMatch] { re.matches(in: s, range: NSRange(s.startIndex..., in: s)).map { m($0, s) } }
    func first(_ s: String) -> RMatch? { re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)).map { m($0, s) } }
    func test(_ s: String) -> Bool { first(s) != nil }
    func whole(_ s: String) -> Bool { first(s).map { $0.range == s.startIndex..<s.endIndex } ?? false }
    func replace(_ s: String, with t: String) -> String {
        re.stringByReplacingMatches(in: s, range: NSRange(s.startIndex..., in: s), withTemplate: t)
    }
}

/// Epoch day of an ISO date (first 10 characters).
func day(_ iso: String) -> Int { parseIsoDate(String(iso.prefix(10))).map(toEpochDay) ?? 0 }
