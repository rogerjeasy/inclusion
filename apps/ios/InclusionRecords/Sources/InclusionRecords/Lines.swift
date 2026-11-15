// Treatment Line Reconstructor (mirror apps/web/src/records/lines.ts).
import Foundation
import InclusionDomain

public struct MedicationCourse: Sendable, Equatable {
    public let drug: DrugEntry
    public let label: String
    public let start: String
    public var end: String?
    public var active: Bool
    public var ref: String?
}

public enum Setting: String, Sendable { case METASTATIC, EARLY, UNCERTAIN }

public struct Regimen: Sendable, Equatable {
    public let id: String
    public let start: String
    public let end: String?
    public let courses: [MedicationCourse]
    public let classes: [String]
    public var setting: Setting
    public var uncertain: Bool
}

public struct Timeline: Sendable, Equatable {
    public let regimens: [Regimen]
    /// Lines in the metastatic setting, or nil when any regimen's setting is uncertain.
    public let metastaticLines: Int?
}

public let REGIMEN_WINDOW_DAYS = 21

private func settingOf(_ start: String, _ since: String?) -> Setting {
    guard let since else { return .UNCERTAIN }
    return day(start) >= day(since) ? .METASTATIC : .EARLY
}

private func uniq(_ xs: [String]) -> [String] { var s = Set<String>(); return xs.filter { s.insert($0).inserted } }

private func build(_ id: String, _ courses: [MedicationCourse], _ setting: Setting, _ uncertain: Bool) -> Regimen {
    let end: String? = courses.contains { $0.active || $0.end == nil } ? nil : courses.compactMap(\.end).sorted().last
    return Regimen(id: id, start: courses.map(\.start).sorted()[0], end: end, courses: courses,
                   classes: uniq(courses.flatMap(\.drug.classes)), setting: setting, uncertain: uncertain)
}

public func countLines(_ r: [Regimen]) -> Int? { r.contains { $0.setting == .UNCERTAIN } ? nil : r.filter { $0.setting == .METASTATIC }.count }

private func timeline(_ r: [Regimen]) -> Timeline { Timeline(regimens: r, metastaticLines: countLines(r)) }

public func reconstruct(_ courses: [MedicationCourse], metastaticSince: String? = nil) -> Timeline {
    let sorted = courses.enumerated().sorted { a, b in
        a.element.start != b.element.start ? a.element.start < b.element.start : a.element.label != b.element.label ? a.element.label < b.element.label : a.offset < b.offset
    }.map(\.element)
    var groups: [[MedicationCourse]] = []
    for c in sorted {
        if let first = groups.last?.first, day(c.start) - day(first.start) <= REGIMEN_WINDOW_DAYS { groups[groups.count - 1].append(c) }
        else { groups.append([c]) }
    }
    var regimens: [Regimen] = []
    for (i, g) in groups.enumerated() {
        let start = g.map(\.start).sorted()[0]
        let overlaps = regimens.last.map { $0.end == nil || day($0.end!) > day(start) } ?? false
        regimens.append(build("r\(i + 1)", g, settingOf(start, metastaticSince), overlaps))
    }
    return timeline(regimens)
}

public func mergeWithNext(_ t: Timeline, _ i: Int) -> Timeline {
    guard i >= 0, i + 1 < t.regimens.count else { return t }
    let a = t.regimens[i], b = t.regimens[i + 1]
    return timeline(Array(t.regimens[..<i]) + [build(a.id, a.courses + b.courses, a.setting, a.uncertain)] + Array(t.regimens[(i + 2)...]))
}

public func splitCourse(_ t: Timeline, _ i: Int, _ ci: Int) -> Timeline {
    guard i >= 0, i < t.regimens.count else { return t }
    let r = t.regimens[i]
    guard ci >= 0, ci < r.courses.count, r.courses.count >= 2 else { return t }
    let left = build(r.id, r.courses.enumerated().filter { $0.offset != ci }.map(\.element), r.setting, r.uncertain)
    let right = build("\(r.id)s\(ci)", [r.courses[ci]], r.setting, false)
    let pair = left.start <= right.start ? [left, right] : [right, left]
    return timeline(Array(t.regimens[..<i]) + pair + Array(t.regimens[(i + 1)...]))
}

public func setSetting(_ t: Timeline, _ i: Int, _ s: Setting) -> Timeline {
    guard i >= 0, i < t.regimens.count else { return t }
    var next = t.regimens
    next[i].setting = s
    next[i].uncertain = false
    return timeline(next)
}

public func timelineCandidates(_ t: Timeline, at: String) -> [Candidate] {
    func describe(_ r: Regimen) -> String { "\(r.courses.map(\.label).joined(separator: " + ")) (\(r.start)\(r.end.map { " to \($0)" } ?? ""))" }
    let source = FactSource(document: .TREATMENT_TIMELINE, date: at, quote: t.regimens.map(describe).joined(separator: "; "))
    let all = t.regimens.flatMap(\.courses)
    if all.isEmpty { return [] }
    func lastOf(_ cs: [MedicationCourse]) -> String? { cs.map { $0.active ? at : ($0.end ?? $0.start) }.sorted().last }
    var out: [Candidate] = []
    if let n = t.metastaticLines { out.append(Candidate(id: "prior_lines_metastatic", value: .number(Double(n)), method: .DETERMINISTIC, source: source)) }
    out.append(Candidate(id: "prior_therapy_classes", value: .set(uniq(all.flatMap(\.drug.classes))), method: .DETERMINISTIC, source: source))
    if let l = lastOf(all) { out.append(Candidate(id: "last_systemic_therapy_date", value: .string(l), method: .DETERMINISTIC, source: source)) }
    if let l = lastOf(all.filter(\.drug.isChemotherapy)) { out.append(Candidate(id: "last_chemotherapy_date", value: .string(l), method: .DETERMINISTIC, source: source)) }
    return out
}
