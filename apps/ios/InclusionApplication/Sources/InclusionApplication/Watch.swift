// Amendment Watch (TRI-06, contract C2), trial families (TRI-08, C3) and Eligibility Calendar
// reminders (MAT-07): deterministic decisions over the bundle everyone downloads and this device's
// own results. Nothing here talks to a server; the server never knows who matched what.
import Foundation
import InclusionDomain

// MARK: - Amendment Watch

/// How an amended trial changed, ready to show: the date, each rule before and after, new sites.
public struct Amendment: Sendable, Equatable {
    public let nctId: String
    public let fromVersion: Int
    public let changedOn: String?
    public let changes: [RuleChange]
    public let sitesChanged: Int
}

public func amendment(_ p: CriteriaProgram) -> Amendment? {
    guard let d = p.diff else { return nil }
    let changes = d.changes ?? d.changed.map { RuleChange(criterionId: $0, kind: .changed) }
    let sites = d.sitesChanged ?? 0
    if changes.isEmpty && sites == 0 { return nil }
    return Amendment(nctId: p.nctId, fromVersion: d.fromVersion, changedOn: d.changedOn, changes: changes, sitesChanged: sites)
}

public struct GroupShift: Sendable, Equatable {
    public let nctId: String
    /// nil: the trial is new in this bundle.
    public let from: MatchGroup?
    public let to: MatchGroup?
}

/// After a new bundle, the trials that matter to this person and whose group changed: a saved
/// trial, or one that was or now is a possible match. The first screening has nothing to compare.
public func watchAlerts(previous: [String: MatchGroup]?, next: [String: MatchGroup], saved: [String]) -> [GroupShift] {
    guard let previous else { return [] }
    let watched = Set(saved).union(previous.filter { $0.value == .possibleMatch }.keys).union(next.filter { $0.value == .possibleMatch }.keys)
    return watched.sorted().compactMap { id in
        let from = previous[id], to = next[id]
        if from == to || (from == nil && to == nil) { return nil }
        return GroupShift(nctId: id, from: from, to: to)
    }
}

/// Amendment notices are rate-limited: at most one quiet notification a day.
public func quietNoticeDue(lastAt: String?, now: Date) -> Bool {
    guard let last = lastAt.flatMap(iso) else { return true }
    return now.timeIntervalSince(last) >= 86_400
}

// MARK: - Trial families (TRI-08)

public enum ResultRow: Sendable, Equatable, Identifiable {
    case trial(String)
    case family(id: String, label: String?, members: [String])
    public var id: String { switch self { case .trial(let t): t; case .family(let f, _, _): f } }
}

/// Collapses family members into one row, placed where its first-ranked member was. A family with a
/// single member in this list reads as an ordinary trial.
public func collapseFamilies(_ ids: [String], _ programs: [String: CriteriaProgram]) -> [ResultRow] {
    var members: [String: [String]] = [:]
    for id in ids { if let f = programs[id]?.family, f.size >= 2 { members[f.id, default: []].append(id) } }
    var seen = Set<String>()
    var out: [ResultRow] = []
    for id in ids {
        guard let f = programs[id]?.family, let m = members[f.id], m.count >= 2 else { out.append(.trial(id)); continue }
        if seen.insert(f.id).inserted { out.append(.family(id: f.id, label: f.label, members: m)) }
    }
    return out
}

// MARK: - Eligibility Calendar reminders (MAT-07)

/// Fires at 9:00 the day before a trial may be possible. nil when that day has come already.
public func reminder(nctId: String, date: String, today: String, body: String) -> LocalReminder? {
    guard let d = parseIsoDate(date), let t = parseIsoDate(today) else { return nil }
    let dayBefore = addDays(d, -1)
    guard compareDates(dayBefore, t) > 0 else { return nil }
    return LocalReminder(id: reminderId(nctId), date: formatIsoDate(dayBefore), hour: 9, body: body)
}

/// Opaque and stable: nothing on the system's notification list names the trial.
public func reminderId(_ nctId: String) -> String {
    var h: UInt64 = 0xcbf2_9ce4_8422_2325
    for b in nctId.utf8 { h = (h ^ UInt64(b)) &* 0x100_0000_01b3 }
    return "reminder-" + String(h, radix: 16)
}

// MARK: - Freshness (TRI-07)

/// A listing not updated for over 12 months: "Call before you travel".
public func isListingStale(_ lastUpdated: String?, today: String) -> Bool {
    guard let u = lastUpdated.flatMap({ parseIsoDate(String($0.prefix(10))) }), let t = parseIsoDate(String(today.prefix(10))) else { return false }
    return compareDates(addMonths(u, 12), t) < 0
}
