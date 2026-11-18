// The matching engine (architecture §9): screen(facts, trials, profile, verdicts, now).
// Pure: no I/O, no model, no clock of its own. The same function powers the results, Door
// Check, the Eligibility Calendar, One Fact Away and near misses.

/// The caller passed something the engine cannot work with (a bad date, profile or plan).
public struct EngineInputError: Error, Equatable, Sendable {
    public let message: String
}

public func requireDate(_ now: String) throws(EngineInputError) -> CivilDate {
    guard let d = parseIsoDate(now) else { throw EngineInputError(message: "now must be an ISO date (YYYY-MM-DD)") }
    return d
}

private func validProfile(_ p: LocationProfile?) throws(EngineInputError) -> LocationProfile? {
    guard let p else { return nil }
    let ok =
        p.lat.isFinite && p.lon.isFinite && abs(p.lat) <= 90 && abs(p.lon) <= 180 && p.radiusKm.isFinite
        && p.radiusKm >= 0
    guard ok else { throw EngineInputError(message: "profile must have valid coordinates and a radius") }
    return p
}

/// Evaluates one trial in full, including its reach. Exposed for the simulators.
public func screenTrial(
    _ trial: CriteriaProgram, _ facts: Facts, _ verdicts: Verdicts, _ profile: LocationProfile?, _ now: CivilDate,
    override: SoftOverride? = nil
) -> TrialResult {
    let r = reach(trial, profile)
    let e = evaluateTrial(trial, facts, verdicts, now, override: override)
    return TrialResult(
        nctId: trial.nctId, group: e.group, criteria: e.criteria, reasons: e.reasons, openKey: e.openKey,
        openOther: e.openOther, distanceKm: r.distanceKm, sitesInRadius: r.sitesInRadius,
        nearestSite: r.nearestSite, notYetChecked: e.notYetChecked)
}

/// Location, recruiting and cancer-type filter (§9.3 step 1). Nil means the trial is kept.
public func exclusionOf(
    _ trial: CriteriaProgram, _ facts: Facts, _ profile: LocationProfile?, _ now: CivilDate
) -> ExcludedTrial? {
    if case .scalar(_, .string(let cancer)) = resolveFact(facts, "primary_cancer", now),
       !trial.scope.containsOrdinal(cancer)
    {
        return ExcludedTrial(nctId: trial.nctId, reason: .outOfScope)
    }
    let r = reach(trial, profile)
    if !r.recruiting { return ExcludedTrial(nctId: trial.nctId, reason: .noRecruitingSite) }
    if r.sitesInRadius == 0 { return ExcludedTrial(nctId: trial.nctId, reason: .outOfArea) }
    return nil
}

public func resolveConfig(shortlistSize: Int?) -> EngineConfig {
    guard let size = shortlistSize, size >= 0 else { return .default }
    return EngineConfig(shortlistSize: size)
}

/// The profile as the engine accepts it, or an input error.
public func checkedProfile(_ p: LocationProfile?) throws(EngineInputError) -> LocationProfile? { try validProfile(p) }

/// One trial's place in a screening: filtered out, or evaluated in full.
public enum TrialScreening: Sendable, Equatable {
    case excluded(ExcludedTrial)
    case evaluated(TrialResult)
}

/// Filters and evaluates one trial (§9.3 steps 1–2). Depends only on this trial, the facts its
/// rules read, its own verdicts, the profile and the date, so a caller may reuse the outcome
/// while those are unchanged (incremental re-screening, MAT-11).
public func screenOne(
    _ trial: CriteriaProgram, _ facts: Facts, _ verdicts: Verdicts, _ profile: LocationProfile?, _ now: CivilDate,
    override: SoftOverride? = nil
) -> TrialScreening {
    if let ex = exclusionOf(trial, facts, profile, now) { return .excluded(ex) }
    return .evaluated(screenTrial(trial, facts, verdicts, profile, now, override: override))
}

/// The fact IDs one trial's outcome can depend on: its rules, its questions and the cancer type.
public func factsReadBy(_ trial: CriteriaProgram) -> Set<String> {
    var ids: Set<String> = ["primary_cancer"]
    for h in trial.hard { ids.formUnion(factsOf(h.predicate)) }
    for q in trial.soft { ids.formUnion(q.facts) }
    return ids
}

/// Screens the patient against every trial: filter, evaluate, classify, rank, shortlist.
public func screen(_ input: ScreenInput, override: SoftOverride? = nil) throws(EngineInputError) -> ScreeningResults {
    let now = try requireDate(input.now)
    let profile = try validProfile(input.profile)
    return try assemble(input) { trial in screenOne(trial, input.facts, input.verdicts, profile, now, override: override) }
}

/// Ranks and shortlists per-trial outcomes (§9.3 steps 3–4). `outcome` is asked once per distinct
/// trial, in bundle order; `screen` and the incremental screener share this, so they can't differ.
public func assemble(
    _ input: ScreenInput, _ outcome: (CriteriaProgram) throws(EngineInputError) -> TrialScreening
) throws(EngineInputError) -> ScreeningResults {
    let config = resolveConfig(shortlistSize: input.shortlistSize)
    var programs: [String: CriteriaProgram] = [:]
    var excluded: [ExcludedTrial] = []
    var evaluated: [TrialResult] = []

    for trial in input.trials {
        if programs[trial.nctId] != nil { continue }  // a bundle never holds duplicates; keep the first
        programs[trial.nctId] = trial
        switch try outcome(trial) {
        case .excluded(let ex): excluded.append(ex)
        case .evaluated(let r): evaluated.append(r)
        }
    }

    let candidates = evaluated.filter { $0.group != .notAMatch }.sorted { compareRanked($0, $1, programs) < 0 }
    let notAMatch = evaluated.filter { $0.group == .notAMatch }.sorted { compareText($0.nctId, $1.nctId) < 0 }

    return ScreeningResults(
        trials: candidates + notAMatch,
        ranking: candidates.map(\.nctId),
        excluded: excluded.sorted { compareText($0.nctId, $1.nctId) < 0 },
        shortlist: Array(candidates.filter(\.notYetChecked).prefix(config.shortlistSize)).map(\.nctId))
}
