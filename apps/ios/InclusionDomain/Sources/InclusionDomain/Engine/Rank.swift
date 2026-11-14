// Transparent ranking (architecture §9.4, MAT-10): a published, deterministic sort key.
// Sponsors and funding are not in the input type, so they cannot affect the order (I8).

private func groupRank(_ g: MatchGroup) -> Int {
    switch g {
    case .possibleMatch: 0
    case .needsConversation: 1
    case .notAMatch: 2
    }
}

/// Phase 3 → 2 → 1/2 → 1, then early phase 1, phase 4 and not applicable.
public func phaseRank(_ phases: [Phase]) -> Int {
    let has = { (p: Phase) in phases.contains { ordinalEquals($0.rawValue, p.rawValue) } }
    if has(.phase3) { return 0 }
    if has(.phase2) { return has(.phase1) ? 2 : 1 }
    if has(.phase1) { return 3 }
    if has(.earlyPhase1) { return 4 }
    if has(.phase4) { return 5 }
    return 6
}

/// YYYY-MM or YYYY-MM-DD, normalized to YYYY-MM-DD so it sorts as text; nil if absent.
private func startKey(_ start: String?) -> String? {
    guard let start else { return nil }
    let b = Array(start.utf8)
    let yearMonth = b.count >= 7 && isASCIIDigits(b[0..<4]) && b[4] == UInt8(ascii: "-") && isASCIIDigits(b[5..<7])
    if yearMonth && b.count == 7 { return start + "-01" }
    if yearMonth && b.count == 10 && b[7] == UInt8(ascii: "-") && isASCIIDigits(b[8..<10]) { return start }
    return nil
}

/// The ranking comparator: negative when `a` ranks first.
func compareRanked(_ a: TrialResult, _ b: TrialResult, _ programs: [String: CriteriaProgram]) -> Int {
    let pa = programs[a.nctId]
    let pb = programs[b.nctId]
    let byGroup = groupRank(a.group) - groupRank(b.group)
    if byGroup != 0 { return byGroup }
    let byOpen = a.openKey.count - b.openKey.count
    if byOpen != 0 { return byOpen }
    if a.distanceKm != b.distanceKm {
        guard let da = a.distanceKm else { return 1 }
        guard let db = b.distanceKm else { return -1 }
        return da < db ? -1 : 1
    }
    let byPhase = phaseRank(pa?.phase ?? []) - phaseRank(pb?.phase ?? [])
    if byPhase != 0 { return byPhase }
    let bySites = b.sitesInRadius - a.sitesInRadius
    if bySites != 0 { return bySites }
    let sa = startKey(pa?.startDate)
    let sb = startKey(pb?.startDate)
    switch (sa, sb) {
    case (nil, nil): break
    case (nil, _): return 1
    case (_, nil): return -1
    case (let sa?, let sb?):
        let c = compareText(sb, sa)
        if c != 0 { return c }
    }
    return compareText(a.nctId, b.nctId)
}

/// Trials by NCT ID, keeping the first copy of a duplicate (as `screen` does).
public func indexTrials(_ trials: [CriteriaProgram]) -> [String: CriteriaProgram] {
    var byId: [String: CriteriaProgram] = [:]
    for t in trials where byId[t.nctId] == nil { byId[t.nctId] = t }
    return byId
}
