// Simulators (architecture §9.5). Each one re-runs the engine on a modified copy of the facts or
// the date, so they share the engine's semantics and its conformance vectors. None calls a model.

private func programsOf(_ input: ScreenInput) -> [String: CriteriaProgram] {
    indexTrials(input.trials)
}

/// Drops cached verdicts for soft questions that read any of the changed facts.
private func invalidateVerdicts(_ trials: [CriteriaProgram], _ verdicts: Verdicts, _ changed: Set<String>) -> Verdicts {
    var stale = Set<String>()
    for t in trials {
        for q in t.soft where q.facts.contains(where: changed.contains) { stale.insert(q.qhash) }
    }
    return verdicts.filter { !stale.contains($0.key) }
}

/// The given results, or a fresh screening when the caller has none.
private func screenedOnce(_ input: ScreenInput, _ results: ScreeningResults?) throws(EngineInputError) -> ScreeningResults {
    if let results { return results }
    return try screen(input)
}

// MARK: - Door Check (MAT-08)

public struct TreatmentPlan: Sendable, Equatable, Codable {
    /// A prior_therapy_classes member, for example ADC_TOPO1.
    public let therapyClass: String
    /// A new regimen in the metastatic setting: adds a line and resets the last-therapy dates.
    public let newMetastaticLine: Bool

    public init(therapyClass: String, newMetastaticLine: Bool) {
        self.therapyClass = therapyClass
        self.newMetastaticLine = newMetastaticLine
    }
}

public struct DoorChange: Sendable, Equatable {
    public let nctId: String
    public let from: MatchGroup
    public let to: MatchGroup
    /// The criteria responsible: newly failing for a closed door, no longer failing for an opened one.
    public let criteria: [String]
}

public struct DoorCheckResult: Sendable, Equatable {
    public let plan: TreatmentPlan
    /// Possible or Needs a conversation today, Not a match after the treatment.
    public let closes: [DoorChange]
    /// Not a match today, Possible or Needs a conversation after the treatment.
    public let opens: [DoorChange]
    /// Moves between Possible match and Needs a conversation.
    public let shifts: [DoorChange]
}

/// The patient's facts as they would be after starting the planned treatment.
public func applyPlan(
    _ facts: Facts, _ plan: TreatmentPlan, _ nowIso: String
) throws(EngineInputError) -> (facts: Facts, changed: Set<String>) {
    let now = try requireDate(nowIso)
    guard let classes = FactCatalog.def("prior_therapy_classes"), classes.domain.containsOrdinal(plan.therapyClass)
    else { throw EngineInputError(message: "unknown therapy class: \(plan.therapyClass)") }
    var next = facts
    var changed: Set<String> = ["prior_therapy_classes"]
    let current = resolveFact(facts, "prior_therapy_classes", now)
    var members: [JSONValue] = []
    var complete = false
    if case .set(_, _, let isComplete) = current, let raw = facts["prior_therapy_classes"]?.value.arrayValue {
        members = raw
        complete = isComplete
    }
    if !members.contains(where: { $0.stringValue.map { ordinalEquals($0, plan.therapyClass) } ?? false }) {
        members.append(.string(plan.therapyClass))
    }
    next["prior_therapy_classes"] = FactInput(value: .array(members), complete: complete)
    if plan.newMetastaticLine {
        if case .scalar(_, .number(let lines)) = resolveFact(facts, "prior_lines_metastatic", now) {
            next["prior_lines_metastatic"] = FactInput(value: .number(lines + 1))
            changed.insert("prior_lines_metastatic")
        }
        next["last_systemic_therapy_date"] = FactInput(value: .string(nowIso))
        changed.insert("last_systemic_therapy_date")
        if FactCatalog.isChemotherapyClass(plan.therapyClass) {
            next["last_chemotherapy_date"] = FactInput(value: .string(nowIso))
            changed.insert("last_chemotherapy_date")
        }
    }
    return (next, changed)
}

private func byNctId(_ x: DoorChange, _ y: DoorChange) -> Bool {
    compareText(x.nctId, y.nctId) < 0
}

public func doorCheck(_ input: ScreenInput, _ plan: TreatmentPlan) throws(EngineInputError) -> DoorCheckResult {
    let before = try screen(input)
    let (facts, changed) = try applyPlan(input.facts, plan, input.now)
    var afterInput = input
    afterInput.facts = facts
    afterInput.verdicts = invalidateVerdicts(input.trials, input.verdicts, changed)
    let after = try screen(afterInput)
    var afterById: [String: TrialResult] = [:]
    for t in after.trials { afterById[t.nctId] = t }
    var closes: [DoorChange] = []
    var opens: [DoorChange] = []
    var shifts: [DoorChange] = []
    for b in before.trials {
        guard let a = afterById[b.nctId], a.group != b.group else { continue }
        if a.group == .notAMatch {
            closes.append(
                DoorChange(nctId: b.nctId, from: b.group, to: a.group, criteria: a.reasons.filter { !b.reasons.contains($0) }))
        } else if b.group == .notAMatch {
            opens.append(
                DoorChange(nctId: b.nctId, from: b.group, to: a.group, criteria: b.reasons.filter { !a.reasons.contains($0) }))
        } else {
            let moved = a.group == .needsConversation ? a.openKey.filter { !b.openKey.contains($0) } : b.openKey
            shifts.append(DoorChange(nctId: b.nctId, from: b.group, to: a.group, criteria: moved))
        }
    }
    return DoorCheckResult(
        plan: plan, closes: closes.sorted(by: byNctId), opens: opens.sorted(by: byNctId),
        shifts: shifts.sorted(by: byNctId))
}

// MARK: - Eligibility Calendar (MAT-07)

public struct CalendarEntry: Sendable, Equatable {
    public let nctId: String
    /// Earliest possible date, per the patient's records. The site confirms.
    public let date: String
    /// The time-window criteria that hold the trial back until then.
    public let criteria: [String]
    /// The group the trial would be in on that date.
    public let groupOnDate: MatchGroup
}

/// For trials that are Not a match today only because of `elapsedAtLeast` windows, the earliest
/// date when every window is satisfied, confirmed by re-screening the trial on that date.
public func eligibilityCalendar(
    _ input: ScreenInput, _ results: ScreeningResults? = nil
) throws(EngineInputError) -> [CalendarEntry] {
    let results = try screenedOnce(input, results)
    let now = try requireDate(input.now)
    let programs = programsOf(input)
    var entries: [CalendarEntry] = []
    for t in results.trials where t.group == .notAMatch {
        guard let trial = programs[t.nctId] else { continue }
        let failing = trial.hard.filter { t.reasons.containsOrdinal($0.id) }
        guard failing.count == t.reasons.count else { continue }
        var windows: [(fact: String, window: TimeWindow)] = []
        for c in failing {
            guard case .elapsedAtLeast(let fact, let window) = c.predicate else { break }
            windows.append((fact, window))
        }
        guard windows.count == failing.count else { continue }
        var earliest: CivilDate?
        for w in windows {
            guard case .date(_, let date) = resolveFact(input.facts, w.fact, now) else {
                earliest = nil
                break
            }
            let opensOn = addWindow(date, w.window)
            if earliest.map({ compareDates(opensOn, $0) > 0 }) ?? true { earliest = opensOn }
        }
        guard let earliest, compareDates(earliest, now) > 0 else { continue }
        let later = screenTrial(trial, input.facts, input.verdicts, input.profile, earliest)
        if later.group == .notAMatch { continue }  // something else closes by then
        entries.append(
            CalendarEntry(
                nctId: t.nctId, date: formatIsoDate(earliest), criteria: failing.map(\.id), groupOnDate: later.group))
    }
    return entries.sorted { a, b in
        let byDate = compareText(a.date, b.date)
        return byDate != 0 ? byDate < 0 : compareText(a.nctId, b.nctId) < 0
    }
}

// MARK: - One Fact Away (MAT-06)

public struct FactImpact: Sendable, Equatable {
    public let fact: String
    /// Trials that leave Needs a conversation whatever the value turns out to be.
    public let settles: Int
    /// settles weighted by 1 / (1 + distanceKm / 50), rounded to 4 decimals.
    public let score: Double
    public let trials: [String]
}

private func collectPredicates(_ p: CriteriaPredicate, _ fact: String, _ out: inout [CriteriaPredicate]) {
    switch p {
    case .all(let args), .any(let args):
        for a in args { collectPredicates(a, fact, &out) }
    default:
        if let f = p.fact, ordinalEquals(f, fact) { out.append(p) }
    }
}

private func clampTo(_ def: FactDef, _ n: Double) -> Double? {
    guard n.isFinite else { return nil }
    if let lo = def.minimum, n < lo { return nil }
    if let hi = def.maximum, n > hi { return nil }
    if def.kind == .integer { return n == n.rounded(.towardZero) ? n : nil }
    return jsRound(n * 1e6) / 1e6
}

/// The candidate values of an unknown fact: its domain, or thresholds ± one unit (§9.5).
/// Malformed predicates contribute no candidates.
private func candidates(
    _ def: FactDef, _ preds: [CriteriaPredicate], _ facts: Facts, _ now: CivilDate, _ nowIso: String
) -> [FactInput] {
    let dated = { (value: JSONValue) -> FactInput in
        FactInput(value: value, observedAt: def.maxAgeMonths != nil ? nowIso : nil)
    }
    switch def.kind {
    case .enum:
        return def.domain.map { dated(.string($0)) }
    case .boolean:
        return [dated(.bool(true)), dated(.bool(false))]
    case .integer, .number:
        var points: [Double] = []
        func around(_ t: Double) {
            for x in [t - def.step, t, t + def.step] {
                if let c = clampTo(def, x), !points.contains(c) { points.append(c) }
            }
        }
        for p in preds {
            switch p {
            case .gte(_, let t), .lte(_, let t): around(t)
            case .between(_, let lo, let hi):
                around(lo)
                around(hi)
            case .eq(_, .number(let t)): around(t)
            case .in(_, let vs), .notIn(_, let vs):
                for case .number(let t) in vs { around(t) }
            default: break
            }
        }
        if points.isEmpty { points.append(def.minimum ?? 0) }
        return points.sorted().map { dated(.number($0)) }
    case .date:
        var dates: [Int: CivilDate] = [:]
        let epoch = CivilDate(y: 1970, m: 1, d: 1)
        func add(_ d: CivilDate) {
            if compareDates(d, now) <= 0 { dates[compareDates(d, epoch)] = d }
        }
        for p in preds {
            let window: TimeWindow
            let atLeast: Bool
            switch p {
            case .elapsedAtLeast(_, let w): (window, atLeast) = (w, true)
            case .elapsedAtMost(_, let w): (window, atLeast) = (w, false)
            case .withinMonths(_, let n): (window, atLeast) = (.months(n), false)
            default: continue
            }
            let boundary = addWindow(now, window, sign: -1)
            add(boundary)
            add(addDays(boundary, atLeast ? 1 : -1))
        }
        if dates.isEmpty { add(now) }
        return dates.keys.sorted().compactMap { dates[$0] }.map { FactInput(value: .string(formatIsoDate($0))) }
    case .set:
        var base: [JSONValue] = []
        if case .set = resolveFact(facts, def.id, now), let raw = facts[def.id]?.value.arrayValue { base = raw }
        var referenced: [String] = []
        for p in preds {
            switch p {
            case .exists(_, let ms), .absent(_, let ms): referenced.append(contentsOf: ms)
            default: break
            }
        }
        let present = base.compactMap(\.stringValue)
        var out = [FactInput(value: .array(base), complete: true)]
        for m in def.domain where referenced.containsOrdinal(m) && !present.containsOrdinal(m) {
            out.append(FactInput(value: .array(base + [.string(m)]), complete: true))
        }
        return out
    }
}

/// Unknown facts, ranked by how many Needs-a-conversation trials they would settle.
public func oneFactAway(_ input: ScreenInput, _ results: ScreeningResults? = nil) throws(EngineInputError) -> [FactImpact] {
    let results = try screenedOnce(input, results)
    let now = try requireDate(input.now)
    let programs = programsOf(input)
    let needs = results.trials.filter { $0.group == .needsConversation }

    // Facts named by an OPEN key criterion in a Needs-a-conversation trial.
    var named: [String: [TrialResult]] = [:]
    for t in needs {
        let facts = uniqueOrdinal(t.criteria.filter { $0.outcome == .open && $0.key }.flatMap(\.unknownFacts))
        for f in facts where !isKnown(input.facts, f, now) { named[f, default: []].append(t) }
    }

    var impacts: [FactImpact] = []
    for fact in sortFactIds(named.keys) {
        guard let def = FactCatalog.def(fact), let trials = named[fact] else { continue }
        var preds: [CriteriaPredicate] = []
        for t in trials {
            for c in programs[t.nctId]?.hard ?? [] { collectPredicates(c.predicate, fact, &preds) }
        }
        let values = candidates(def, preds, input.facts, now, input.now)
        var settled: [TrialResult] = []
        for t in trials {
            guard let trial = programs[t.nctId] else { continue }
            let leaves = values.allSatisfy { v in
                var facts = input.facts
                facts[fact] = v
                // A soft question counts as settled only when every fact it lists becomes known.
                let override: SoftOverride = { q in
                    if let cached = input.verdicts[q.qhash], cached != .unknown { return nil }
                    if !q.facts.containsOrdinal(fact) || !q.facts.allSatisfy({ isKnown(facts, $0, now) }) { return nil }
                    return q.kind == .inclusion ? .true : .false
                }
                return evaluateTrial(trial, facts, input.verdicts, now, override: override).group != .needsConversation
            }
            if leaves { settled.append(t) }
        }
        if settled.isEmpty { continue }
        let score = settled.reduce(0.0) { s, t in s + 1 / (1 + (t.distanceKm ?? 0) / 50) }
        impacts.append(
            FactImpact(
                fact: fact, settles: settled.count, score: jsRound(score * 1e4) / 1e4,
                trials: settled.map(\.nctId).sorted { compareText($0, $1) < 0 }))
    }
    let n = { (f: String) in FactCatalog.def(f)?.n ?? 0 }
    return impacts.sorted { a, b in
        if a.score != b.score { return a.score > b.score }
        if a.settles != b.settles { return a.settles > b.settles }
        return n(a.fact) < n(b.fact)
    }
}

// MARK: - Near misses (MAT-09)

public enum NearMissReason: String, Sendable, Codable {
    case rescreened = "RESCREENED"
    case timeWindow = "TIME_WINDOW"
}

public struct NearMiss: Sendable, Equatable {
    public let nctId: String
    public let criterion: String
    public let reason: NearMissReason
    public let facts: [String]
}

/// Trials that fail on exactly one criterion that may change: a re-measured lab or a time window.
public func nearMisses(_ input: ScreenInput, _ results: ScreeningResults? = nil) throws(EngineInputError) -> [NearMiss] {
    let results = try screenedOnce(input, results)
    let programs = programsOf(input)
    var out: [NearMiss] = []
    for t in results.trials where t.group == .notAMatch && t.reasons.count == 1 {
        guard let c = programs[t.nctId]?.hard.first(where: { ordinalEquals($0.id, t.reasons[0]) }) else { continue }
        let isTimeWindow: Bool =
            switch c.predicate {
            case .elapsedAtLeast, .elapsedAtMost, .withinMonths: true
            case .malformed(let op, _): op == "elapsedAtLeast" || op == "elapsedAtMost" || op == "withinMonths"
            default: false
            }
        let reason: NearMissReason? = c.rescreened ? .rescreened : isTimeWindow ? .timeWindow : nil
        if let reason {
            out.append(NearMiss(nctId: t.nctId, criterion: c.id, reason: reason, facts: factsOf(c.predicate)))
        }
    }
    return out.sorted { compareText($0.nctId, $1.nctId) < 0 }
}
