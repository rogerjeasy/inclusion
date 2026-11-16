// Planning tools over the public trial list, deterministic and on the device. Ports of the web's
// application/patient/compare.ts (MAT-12) and application/trials/browse.ts (TRI-09); keep in step.
import Foundation
import InclusionDomain

// MARK: - Compare (MAT-12)

public let MAX_COMPARE = 3

public struct GeoPoint: Sendable, Equatable { public let lat: Double, lon: Double; public init(lat: Double, lon: Double) { self.lat = lat; self.lon = lon } }

public struct CompareColumn: Sendable, Equatable {
    public let nctId: String
    public let title: String
    public let phase: [Phase]
    /// nil before the patient has screened.
    public let group: MatchGroup?
    public let nearestKm: Int?
    public let recruitingSites: Int
    public let burden: [String: BurdenItem]
    public let pass: Int, fail: Int, open: Int
    /// Facts that would settle this trial's open criteria, most-cited first.
    public let openFacts: [String]
    public let lastUpdated: String?
    /// Not updated for over a year (TRI-07).
    public let stale: Bool
}

private func recruiting(_ s: Site) -> Bool { s.status.rawValue == "RECRUITING" }

private func distinct(_ ids: [String]) -> [String] {
    var seen = Set<String>(); return ids.filter { seen.insert($0).inserted }
}

public func pickCompare(_ ids: [String], known: [String: CriteriaProgram]) -> [String] {
    Array(distinct(ids.filter { known[$0] != nil }).prefix(MAX_COMPARE))
}

public func toggleCompare(_ ids: [String], _ nctId: String) -> [String] {
    if ids.contains(nctId) { return ids.filter { $0 != nctId } }
    return ids.count >= MAX_COMPARE ? ids : ids + [nctId]
}

/// Saved trials first, then the ranked open results, without duplicates.
public func compareCandidates(saved: [String], results: ScreeningResults?, known: [String: CriteriaProgram]) -> [String] {
    distinct((saved + (results?.ranking ?? [])).filter { known[$0] != nil })
}

private func nearestRecruitingKm(_ p: CriteriaProgram, _ at: GeoPoint?) -> Double? {
    guard let at else { return nil }
    return p.sites.filter(recruiting).compactMap { s in
        guard let lat = s.lat, let lon = s.lon else { return nil }
        return haversineKm(at.lat, at.lon, lat, lon)
    }.min()
}

private func isStale(_ lastUpdated: String?, today: String) -> Bool {
    let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.timeZone = TimeZone(identifier: "UTC"); f.locale = Locale(identifier: "en_US_POSIX")
    guard let u = lastUpdated.flatMap({ f.date(from: String($0.prefix(10))) }), let t = f.date(from: String(today.prefix(10))) else { return false }
    return t.timeIntervalSince(u) > 365 * 86_400
}

public func compareColumns(_ ids: [String], programs: [String: CriteriaProgram], results: ScreeningResults?, at: GeoPoint?, today: String) -> [CompareColumn] {
    let byId = Dictionary((results?.trials ?? []).map { ($0.nctId, $0) }, uniquingKeysWith: { a, _ in a })
    return pickCompare(ids, known: programs).compactMap { id in
        guard let p = programs[id] else { return nil }
        let r = byId[id]
        let crit = r?.criteria ?? []
        var counts: [String: Int] = [:]
        var order: [String] = []
        for c in crit where c.outcome == .open { for f in c.unknownFacts { if counts[f] == nil { order.append(f) }; counts[f, default: 0] += 1 } }
        let openFacts = order.sorted { (counts[$0]!, $1) > (counts[$1]!, $0) }
        return CompareColumn(
            nctId: id, title: p.title, phase: p.phase, group: r?.group,
            nearestKm: nearestRecruitingKm(p, at).map { Int($0.rounded()) },
            recruitingSites: p.sites.filter(recruiting).count,
            burden: Dictionary(p.burden.map { ($0.item, $0) }, uniquingKeysWith: { a, _ in a }),
            pass: crit.filter { $0.outcome == .pass }.count,
            fail: crit.filter { $0.outcome == .fail }.count,
            open: crit.filter { $0.outcome == .open }.count,
            openFacts: openFacts, lastUpdated: p.lastUpdated, stale: isStale(p.lastUpdated, today: today))
    }
}

// MARK: - Browse without records (TRI-09)

public let BROWSE_CANCERS = ["BREAST", "NSCLC"]
public let BROWSE_PHASES: [Phase] = [.phase1, .phase2, .phase3]

public enum BrowseSort: String, Sendable, CaseIterable { case updated = "UPDATED", distance = "DISTANCE", phase = "PHASE" }

public struct BrowseFilters: Sendable, Equatable {
    public var query = ""
    public var cancer: String?
    public var phase: Phase?
    public var withinKm: Int?
    public var noPlacebo = false
    public var noNewBiopsy = false
    public var sort: BrowseSort = .updated
    public init() {}
}

public struct BrowseItem: Sendable, Equatable { public let program: CriteriaProgram; public let nearestKm: Int?; public let recruitingSites: Int }

private func fold(_ s: String) -> String { s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil) }

private func hasPhase(_ phases: [Phase], _ wanted: Phase) -> Bool {
    phases.contains { $0 == wanted || (wanted == .phase1 && $0 == .earlyPhase1) }
}

private let PHASE_ORDER: [String: Int] = ["NA": 0, "EARLY_PHASE1": 1, "PHASE1": 2, "PHASE2": 3, "PHASE3": 4, "PHASE4": 5]

public func browseTrials(_ programs: [CriteriaProgram], _ f: BrowseFilters, near: GeoPoint?) -> [BrowseItem] {
    let words = fold(f.query).split(whereSeparator: \.isWhitespace).map(String.init)
    var out: [BrowseItem] = []
    for p in programs {
        if let c = f.cancer, !p.scope.contains(c) { continue }
        if let ph = f.phase, !hasPhase(p.phase, ph) { continue }
        if !words.isEmpty {
            let hay = fold(([p.nctId, p.title, p.plainSummary] + p.sites.flatMap { [$0.city, $0.state ?? ""] }).joined(separator: " "))
            if !words.allSatisfy({ hay.contains($0) }) { continue }
        }
        let burden = Dictionary(p.burden.map { ($0.item, $0.value) }, uniquingKeysWith: { a, _ in a })
        if f.noPlacebo && burden["PLACEBO"] != "NO" { continue }
        if f.noNewBiopsy && !["NOT_REQUIRED", "OPTIONAL"].contains(burden["NEW_BIOPSY"] ?? "") { continue }
        let km = nearestRecruitingKm(p, near)
        if let w = f.withinKm, near != nil, km == nil || km! > Double(w) { continue }
        out.append(BrowseItem(program: p, nearestKm: km.map { Int($0.rounded()) }, recruitingSites: p.sites.filter(recruiting).count))
    }
    func updated(_ a: BrowseItem, _ b: BrowseItem) -> Bool {
        let ua = a.program.lastUpdated ?? "", ub = b.program.lastUpdated ?? ""
        return ua != ub ? ua > ub : a.program.nctId < b.program.nctId
    }
    func phaseOf(_ i: BrowseItem) -> Int { i.program.phase.map { PHASE_ORDER[$0.rawValue] ?? 0 }.max() ?? 0 }
    return out.sorted { a, b in
        if f.sort == .distance, near != nil {
            switch (a.nearestKm, b.nearestKm) {
            case let (x?, y?) where x != y: return x < y
            case (nil, _?): return false
            case (_?, nil): return true
            default: break
            }
        }
        if f.sort == .phase, phaseOf(a) != phaseOf(b) { return phaseOf(a) > phaseOf(b) }
        return updated(a, b)
    }
}
