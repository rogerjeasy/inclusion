// Results Before the Call (RBC-02/03): the deterministic half, a port of
// apps/web/src/domain/results/results.ts. Which incoming results are new to the vault, how a lab
// moved against the patient's own history and the lab's range, and which trial doors a new value
// opens or closes. Pure; checked by packages/conformance/results/results.json.
import Foundation

/// One coded lab value, as a record states it. Private: it stays on the device.
public struct LabValue: Sendable, Equatable, Codable, Hashable {
    /// PUBLIC_TESTS id (anc, cea, …).
    public var code: String
    public var value: Double
    public var unit: String
    public var date: String
    public var low: Double?
    public var high: Double?
    public var ref: String?

    public init(
        code: String, value: Double, unit: String, date: String, low: Double? = nil, high: Double? = nil,
        ref: String? = nil
    ) {
        self.code = code
        self.value = value
        self.unit = unit
        self.date = date
        self.low = low
        self.high = high
        self.ref = ref
    }
}

public enum ReportKind: String, Sendable, Codable { case imaging = "IMAGING", pathology = "PATHOLOGY" }

/// One narrative report (radiology or pathology). The text stays on the device.
public struct NarrativeReport: Sendable, Equatable, Codable {
    public var kind: ReportKind
    public var code: String
    public var title: String
    public var date: String
    public var text: String
    public var ref: String?

    public init(kind: ReportKind, code: String, title: String, date: String, text: String, ref: String? = nil) {
        self.kind = kind
        self.code = code
        self.title = title
        self.date = date
        self.text = text
        self.ref = ref
    }

    public var stub: ReportStub { ReportStub(kind: kind, code: code, title: title, date: date) }
}

/// What identifies a report the vault has seen (no text).
public struct ReportStub: Sendable, Equatable, Codable {
    public var kind: ReportKind
    public var code: String
    public var title: String
    public var date: String
    public init(kind: ReportKind, code: String, title: String, date: String) {
        self.kind = kind
        self.code = code
        self.title = title
        self.date = date
    }
}

/// What the vault already holds: every lab value seen and every report seen.
public struct HeldResults: Sendable, Equatable, Codable {
    public var labs: [LabValue]
    public var reports: [ReportStub]
    /// FHIR references the vault already holds (facts' sources and earlier results).
    public var refs: [String]
    public init(labs: [LabValue], reports: [ReportStub], refs: [String]) {
        self.labs = labs
        self.reports = reports
        self.refs = refs
    }
}

public struct ResultsDiff: Sendable, Equatable, Codable {
    public let newLabs: [LabValue]
    public let backfillLabs: [LabValue]
    public let newReports: [NarrativeReport]
    public let backfillReports: [NarrativeReport]
    public let duplicates: Int
}

/// Rounds to 4 decimals the same way on every platform (half up).
public func round4(_ x: Double) -> Double { (x * 10_000 + 0.5).rounded(.down) / 10_000 }

/// Whitespace collapsed, trimmed and lower-cased (the web's `squash`).
public func squashText(_ s: String) -> String {
    s.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespaces).lowercased()
}

/// JavaScript's String(number) for the values a lab key holds (integers without ".0").
func jsNumber(_ x: Double) -> String {
    if x == x.rounded(), abs(x) < 1e15 { return String(Int64(x)) }
    return "\(x)"
}

public func labKey(_ l: LabValue) -> String { "\(l.code)|\(l.date)|\(jsNumber(round4(l.value)))" }

public func reportKey(kind: ReportKind, date: String, title: String) -> String {
    "\(kind.rawValue)|\(date)|\(squashText(title))"
}

private func before(_ a: String, _ b: String) -> Bool { compareText(a, b) < 0 }

/// Diffs incoming results against what the vault holds (see the web module for the rules).
public func diffResults(_ held: HeldResults, labs: [LabValue], reports: [NarrativeReport]) -> ResultsDiff {
    var keys = Set(held.labs.map(labKey))
    var refs = Set(held.refs)
    for l in held.labs { if let r = l.ref { refs.insert(r) } }
    var latest: [String: String] = [:]
    for l in held.labs where compareText(l.date, latest[l.code] ?? "") > 0 { latest[l.code] = l.date }
    var duplicates = 0
    var newLabs: [LabValue] = []
    var backfillLabs: [LabValue] = []
    for l in labs {
        let k = labKey(l)
        if keys.contains(k) || (l.ref.map(refs.contains) ?? false) {
            duplicates += 1
            continue
        }
        keys.insert(k)
        if let r = l.ref { refs.insert(r) }
        if let last = latest[l.code], before(l.date, last) { backfillLabs.append(l) } else { newLabs.append(l) }
    }
    var rKeys = Set(held.reports.map { reportKey(kind: $0.kind, date: $0.date, title: $0.title) })
    var rLatest: [ReportKind: String] = [:]
    for r in held.reports where compareText(r.date, rLatest[r.kind] ?? "") > 0 { rLatest[r.kind] = r.date }
    var newReports: [NarrativeReport] = []
    var backfillReports: [NarrativeReport] = []
    for r in reports {
        let k = reportKey(kind: r.kind, date: r.date, title: r.title)
        if rKeys.contains(k) || (r.ref.map(refs.contains) ?? false) {
            duplicates += 1
            continue
        }
        rKeys.insert(k)
        if let ref = r.ref { refs.insert(ref) }
        if let last = rLatest[r.kind], before(r.date, last) { backfillReports.append(r) } else { newReports.append(r) }
    }
    let byLab: (LabValue, LabValue) -> Bool = { a, b in
        let d = compareText(b.date, a.date)
        return d != 0 ? d < 0 : before(a.code, b.code)
    }
    let byReport: (NarrativeReport, NarrativeReport) -> Bool = { a, b in
        let d = compareText(b.date, a.date)
        return d != 0 ? d < 0 : before(squashText(a.title), squashText(b.title))
    }
    return ResultsDiff(
        newLabs: stableSorted(newLabs, byLab), backfillLabs: stableSorted(backfillLabs, byLab),
        newReports: stableSorted(newReports, byReport), backfillReports: stableSorted(backfillReports, byReport),
        duplicates: duplicates)
}

/// JavaScript's Array.prototype.sort is stable; Swift's sort is not guaranteed to be.
func stableSorted<T>(_ xs: [T], _ less: (T, T) -> Bool) -> [T] {
    xs.enumerated().sorted { a, b in
        if less(a.element, b.element) { return true }
        if less(b.element, a.element) { return false }
        return a.offset < b.offset
    }.map(\.element)
}

// MARK: - Trends

public enum RangeFlag: String, Sendable, Codable {
    case low = "LOW", high = "HIGH", inRange = "IN_RANGE", noRange = "NO_RANGE"
}

public struct TrendPoint: Sendable, Equatable, Codable {
    public let date: String
    public let value: Double
    public let flag: RangeFlag
}

public struct ChangeLine: Sendable, Equatable, Codable {
    public enum Kind: String, Sendable, Codable { case first = "FIRST", up = "UP", down = "DOWN", same = "SAME" }
    public enum RangeMove: String, Sendable, Codable {
        case backInRange = "BACK_IN_RANGE", outOfRange = "OUT_OF_RANGE", none = "NONE"
    }
    public let kind: Kind
    public let to: Double
    public let toDate: String
    public let from: Double?
    public let fromDate: String?
    public let delta: Double?
    public let range: RangeMove
}

public struct LabRange: Sendable, Equatable, Codable {
    public let low: Double?
    public let high: Double?
}

public struct Trend: Sendable, Equatable, Codable {
    public let code: String
    public let unit: String
    public let points: [TrendPoint]
    public let range: LabRange?
    public let change: ChangeLine?

    enum CodingKeys: String, CodingKey { case code, unit, points, range, change }

    // `range` and `change` are JSON null when absent, as on the web.
    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(code, forKey: .code)
        try c.encode(unit, forKey: .unit)
        try c.encode(points, forKey: .points)
        if let range { try c.encode(range, forKey: .range) } else { try c.encodeNil(forKey: .range) }
        if let change { try c.encode(change, forKey: .change) } else { try c.encodeNil(forKey: .change) }
    }
}

public let maxTrendPoints = 24

public func flagOf(value: Double, low: Double?, high: Double?) -> RangeFlag {
    if low == nil && high == nil { return .noRange }
    if let low, value < low { return .low }
    if let high, value > high { return .high }
    return .inRange
}

public func flagOf(_ l: LabValue) -> RangeFlag { flagOf(value: l.value, low: l.low, high: l.high) }

/// One test's history, oldest first: one point per date (the last value given for that date wins).
public func trendOf(_ history: [LabValue], _ code: String) -> Trend {
    var order: [String] = []
    var byDate: [String: LabValue] = [:]
    for l in history where l.code == code {
        if byDate[l.date] == nil { order.append(l.date) }
        byDate[l.date] = l
    }
    let values = Array(stableSorted(order.compactMap { byDate[$0] }) { before($0.date, $1.date) }.suffix(maxTrendPoints))
    let points = values.map { TrendPoint(date: $0.date, value: $0.value, flag: flagOf($0)) }
    let withRange = values.reversed().first { $0.low != nil || $0.high != nil }
    let range = withRange.map { LabRange(low: $0.low, high: $0.high) }
    var change: ChangeLine?
    if let last = points.last {
        if points.count < 2 {
            change = ChangeLine(kind: .first, to: last.value, toDate: last.date, from: nil, fromDate: nil, delta: nil, range: .none)
        } else {
            let prev = points[points.count - 2]
            let delta = round4(last.value - prev.value)
            let out: (RangeFlag) -> Bool = { $0 == .low || $0 == .high }
            change = ChangeLine(
                kind: delta > 0 ? .up : delta < 0 ? .down : .same, to: last.value, toDate: last.date, from: prev.value,
                fromDate: prev.date, delta: delta,
                range: out(prev.flag) && last.flag == .inRange
                    ? .backInRange : prev.flag == .inRange && out(last.flag) ? .outOfRange : .none)
        }
    }
    return Trend(code: code, unit: values.last?.unit ?? "", points: points, range: range, change: change)
}

// MARK: - Door changes

public struct ResultDoor: Sendable, Equatable, Codable {
    public let nctId: String
    public let from: MatchGroup
    public let to: MatchGroup
    public init(nctId: String, from: MatchGroup, to: MatchGroup) {
        self.nctId = nctId
        self.from = from
        self.to = to
    }
}

public struct RuleFlips: Sendable, Equatable, Codable {
    public let category: TestCategory
    public let nowPass: [String]
    public let nowFail: [String]
    public init(category: TestCategory, nowPass: [String], nowFail: [String]) {
        self.category = category
        self.nowPass = nowPass
        self.nowFail = nowFail
    }
}

public struct ResultDoorChanges: Sendable, Equatable, Codable {
    public let opened: [ResultDoor]
    public let closed: [ResultDoor]
    public let shifted: [ResultDoor]
    public let rules: [RuleFlips]

    public init(opened: [ResultDoor], closed: [ResultDoor], shifted: [ResultDoor], rules: [RuleFlips]) {
        self.opened = opened
        self.closed = closed
        self.shifted = shifted
        self.rules = rules
    }
}

private let categoryOrder: [TestCategory] = [.bloodCount, .kidney, .liver, .heart, .tumorMarker, .imaging, .pathology]

private func dropVerdicts(_ trials: [CriteriaProgram], _ verdicts: Verdicts, _ changed: Set<String>) -> Verdicts {
    var stale = Set<String>()
    for t in trials { for q in t.soft where q.facts.contains(where: changed.contains) { stale.insert(q.qhash) } }
    return verdicts.filter { !stale.contains($0.key) }
}

/// Screens before and after new values (the same engine) and reports the doors that opened or closed
/// and, per test group, the trials whose rules flipped.
public func resultDoorChanges(_ input: ScreenInput, next: Facts, changed: [String]) throws(EngineInputError)
    -> ResultDoorChanges
{
    let changedSet = Set(changed)
    let beforeRun = try screen(input)
    var afterInput = input
    afterInput.facts = next
    afterInput.verdicts = dropVerdicts(input.trials, input.verdicts, changedSet)
    let after = try screen(afterInput)
    var afterById: [String: TrialResult] = [:]
    for t in after.trials { afterById[t.nctId] = t }
    var opened: [ResultDoor] = []
    var closed: [ResultDoor] = []
    var shifted: [ResultDoor] = []
    var pass: [TestCategory: Set<String>] = [:]
    var fail: [TestCategory: Set<String>] = [:]
    for b in beforeRun.trials {
        guard let a = afterById[b.nctId] else { continue }
        if a.group != b.group {
            let door = ResultDoor(nctId: b.nctId, from: b.group, to: a.group)
            if a.group == .notAMatch { closed.append(door) } else if b.group == .notAMatch { opened.append(door) } else {
                shifted.append(door)
            }
        }
        var prior: [String: CriterionResult] = [:]
        for c in b.criteria where prior[c.id] == nil { prior[c.id] = c }
        for c in a.criteria {
            guard let p = prior[c.id] else { continue }
            for f in c.facts where changedSet.contains(f) {
                guard let category = testForFact(f)?.category else { continue }
                if p.outcome != .pass && c.outcome == .pass { pass[category, default: []].insert(b.nctId) }
                if p.outcome != .fail && c.outcome == .fail { fail[category, default: []].insert(b.nctId) }
            }
        }
    }
    let sorted: (Set<String>?) -> [String] = { ($0 ?? []).sorted(by: before) }
    let byId: (ResultDoor, ResultDoor) -> Bool = { before($0.nctId, $1.nctId) }
    return ResultDoorChanges(
        opened: opened.sorted(by: byId), closed: closed.sorted(by: byId), shifted: shifted.sorted(by: byId),
        rules: categoryOrder.filter { pass[$0] != nil || fail[$0] != nil }.map {
            RuleFlips(category: $0, nowPass: sorted(pass[$0]), nowFail: sorted(fail[$0]))
        })
}
