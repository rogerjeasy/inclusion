// Crossroads (GRAND-PRIZE §4.4): applies each hypothetical path to a copy of the confirmed facts
// (Door Check's applyPlan), re-runs the engine on the day the path would stop working, and asks the
// Eligibility Calendar which doors then open on a date. No model, no ranking, no recommendation.
// See crossroads.ts; the shared `crossroadsPaths` vectors keep the platforms identical.

public enum CrossroadsPathKind: String, Sendable, Codable, CaseIterable {
    case therapy = "THERAPY", trial = "TRIAL", trialOnDate = "TRIAL_ON_DATE", watch = "WATCH"
}

public enum CrossroadsStatus: String, Sendable, Codable {
    case ok = "OK", unknownClass = "UNKNOWN_CLASS", unknownTrial = "UNKNOWN_TRIAL", noDate = "NO_DATE"
}

public enum CrossroadsEventKind: String, Sendable, Codable {
    case today = "TODAY", start = "START", stop = "STOP", opens = "OPENS"
}

public struct CrossroadsPath: Sendable, Equatable, Codable {
    public let id: String
    public let kind: CrossroadsPathKind
    /// THERAPY: required. TRIAL kinds: the study drug's class if known, else INVESTIGATIONAL.
    public let therapyClass: String?
    /// TRIAL kinds only.
    public let nctId: String?

    public init(id: String, kind: CrossroadsPathKind, therapyClass: String? = nil, nctId: String? = nil) {
        self.id = id
        self.kind = kind
        self.therapyClass = therapyClass
        self.nctId = nctId
    }
}

public struct CrossroadsDoor: Sendable, Equatable {
    public let nctId: String
    public let criteria: [String]
}

public struct CrossroadsDate: Sendable, Equatable {
    public let nctId: String
    public let date: String
}

public struct CrossroadsTravel: Sendable, Equatable {
    public let km: Double
    public let roundTripMinutes: Int
    /// Study visits per month in tenths (14 = 1.4); nil when the listing has no schedule.
    public let visitsPerMonthTenths: Int?
    public let monthlyMinutes: Int?
}

public struct CrossroadsEvent: Sendable, Equatable {
    public let kind: CrossroadsEventKind
    public let date: String
    public let day: Int
    public let nctId: String?
}

public struct CrossroadsOutcome: Sendable, Equatable {
    public let pathId: String
    public let kind: CrossroadsPathKind
    public let status: CrossroadsStatus
    public let therapyClass: String?
    public let nctId: String?
    public let startDate: String?
    public let stopDate: String?
    public let ownGroup: MatchGroup?
    public let openNow: [String]
    public let closed: [CrossroadsDoor]
    public let stillOpen: [String]
    public let opened: [CrossroadsDoor]
    public let opensOn: [CrossroadsDate]
    public let travel: CrossroadsTravel?
    public let timeline: [CrossroadsEvent]
}

public struct CrossroadsResult: Sendable, Equatable {
    public let now: String
    public let stopAfterMonths: Int
    public let openNow: [String]
    public let paths: [CrossroadsOutcome]
}

/// Planning speed for travel time from straight-line distance (an estimate, said on screen).
public let travelKmh = 60
public let minStopMonths = 1
public let maxStopMonths = 24
public let investigationalClass = "INVESTIGATIONAL"

/// Whole months in [minStopMonths, maxStopMonths]; anything that is not a number → 6.
public func stopMonths(_ n: Double) -> Int {
    guard n.isFinite else { return 6 }
    return Int(min(Double(maxStopMonths), max(Double(minStopMonths), n.rounded(.towardZero))))
}

private func isOpen(_ g: MatchGroup) -> Bool { g != .notAMatch }

/// Study visits per 30 days as a fraction: EVERY_N_WEEKS → 30 / 7N, WEEKLY → 30 / 7, MONTHLY → 1.
public func visitRate(_ program: CriteriaProgram) -> (num: Int, den: Int)? {
    guard let v = program.burden.first(where: { $0.item == "VISIT_FREQUENCY" })?.value else { return nil }
    if v == "WEEKLY" { return (30, 7) }
    if v == "MONTHLY" { return (1, 1) }
    let prefix = "EVERY_", suffix = "_WEEKS"
    guard v.hasPrefix(prefix), v.hasSuffix(suffix), v.count > prefix.count + suffix.count else { return nil }
    let digits = v.dropFirst(prefix.count).dropLast(suffix.count)
    guard digits.allSatisfy({ $0.isASCII && $0.isNumber }), let w = Int(digits), w > 0 else { return nil }
    return (30, 7 * w)
}

/// Travel to the nearest recruiting site in range, from site coordinates, on the device.
public func travelTo(_ program: CriteriaProgram, _ input: ScreenInput) -> CrossroadsTravel? {
    guard let profile = input.profile, let km = reach(program, profile).distanceKm else { return nil }
    let roundTrip = Int(jsRound((km * 2 * 60) / Double(travelKmh)))
    let rate = visitRate(program)
    return CrossroadsTravel(
        km: km,
        roundTripMinutes: roundTrip,
        visitsPerMonthTenths: rate.map { Int(jsRound(Double($0.num * 10) / Double($0.den))) },
        monthlyMinutes: rate.map { Int(jsRound((Double(roundTrip) * Double($0.num)) / Double($0.den))) })
}

private func openIds(_ r: ScreeningResults, _ skip: String?) -> [String] {
    r.trials.filter { isOpen($0.group) && $0.nctId != skip }.map(\.nctId)
}

private func days(_ from: CivilDate, _ to: CivilDate) -> Int { toEpochDay(to) - toEpochDay(from) }

private func failed(
    _ input: ScreenInput, _ path: CrossroadsPath, _ status: CrossroadsStatus, _ openNow: [String]
) -> CrossroadsOutcome {
    CrossroadsOutcome(
        pathId: path.id, kind: path.kind, status: status, therapyClass: nil, nctId: path.nctId, startDate: nil,
        stopDate: nil, ownGroup: nil, openNow: openNow, closed: [], stillOpen: [], opened: [], opensOn: [],
        travel: nil, timeline: [CrossroadsEvent(kind: .today, date: input.now, day: 0, nctId: nil)])
}

/// Simulates one path against today's screening.
public func simulatePath(
    _ input: ScreenInput, _ path: CrossroadsPath, stopAfterMonths: Double, before given: ScreeningResults? = nil
) throws(EngineInputError) -> CrossroadsOutcome {
    let before: ScreeningResults
    if let given { before = given } else { before = try screen(input) }
    let now = try requireDate(input.now)
    let months = stopMonths(stopAfterMonths)
    let programs = indexTrials(input.trials)
    let isTrial = path.kind == .trial || path.kind == .trialOnDate
    let own = isTrial ? path.nctId : nil
    let openNow = openIds(before, own)

    let classes = FactCatalog.def("prior_therapy_classes")?.domain ?? []
    let therapyClass: String?
    switch path.kind {
    case .watch: therapyClass = nil
    case .therapy: therapyClass = path.therapyClass ?? ""
    case .trial, .trialOnDate: therapyClass = path.therapyClass ?? investigationalClass
    }
    if let c = therapyClass, !classes.containsOrdinal(c) { return failed(input, path, .unknownClass, openNow) }
    let program = own.flatMap { programs[$0] }
    if isTrial && program == nil { return failed(input, path, .unknownTrial, openNow) }

    var start: CivilDate? = path.kind == .watch ? nil : now
    var ownGroup: MatchGroup?
    if let program, path.kind == .trial {
        ownGroup = screenTrial(program, input.facts, input.verdicts, input.profile, now).group
    } else if let program, path.kind == .trialOnDate {
        guard let entry = try eligibilityCalendar(input, before).first(where: { $0.nctId == program.nctId }) else {
            return failed(input, path, .noDate, openNow)
        }
        start = try requireDate(entry.date)
        ownGroup = entry.groupOnDate
    }
    let stop = addMonths(start ?? now, months)
    let stopIso = formatIsoDate(stop)

    var facts = input.facts
    var changed = Set<String>()
    if let c = therapyClass {
        let planned = try applyPlan(input.facts, TreatmentPlan(therapyClass: c, newMetastaticLine: true), stopIso)
        facts = planned.facts
        changed = planned.changed
    }
    var afterInput = input
    afterInput.facts = facts
    afterInput.now = stopIso
    afterInput.verdicts = invalidateVerdicts(input.trials, input.verdicts, changed)
    let after = try screen(afterInput)
    let calendar = try eligibilityCalendar(afterInput, after).filter { $0.nctId != own }
    let dated = Set(calendar.map(\.nctId))
    var afterById: [String: TrialResult] = [:]
    for t in after.trials { afterById[t.nctId] = t }

    var closed: [CrossroadsDoor] = []
    var stillOpen: [String] = []
    for id in openNow {
        let a = afterById[id]
        if let a, isOpen(a.group) {
            stillOpen.append(id)
        } else if !dated.contains(id) {
            closed.append(CrossroadsDoor(nctId: id, criteria: a?.reasons ?? []))
        }
    }
    // A door "opens" only when every reason it was closed is a deterministic rule.
    var opened: [CrossroadsDoor] = []
    for b in before.trials where !isOpen(b.group) && b.nctId != own {
        guard let a = afterById[b.nctId], isOpen(a.group) else { continue }
        let hard = Set((programs[b.nctId]?.hard ?? []).map(\.id))
        guard !b.reasons.isEmpty, b.reasons.allSatisfy(hard.contains) else { continue }
        opened.append(CrossroadsDoor(nctId: b.nctId, criteria: b.reasons.filter { !a.reasons.contains($0) }))
    }
    let opensOn = calendar.map { CrossroadsDate(nctId: $0.nctId, date: $0.date) }

    var timeline = [CrossroadsEvent(kind: .today, date: input.now, day: 0, nctId: nil)]
    if let start, compareDates(start, now) > 0 {
        timeline.append(CrossroadsEvent(kind: .start, date: formatIsoDate(start), day: days(now, start), nctId: nil))
    } else if start != nil {
        timeline.append(CrossroadsEvent(kind: .start, date: input.now, day: 0, nctId: nil))
    }
    timeline.append(CrossroadsEvent(kind: .stop, date: stopIso, day: days(now, stop), nctId: nil))
    for e in opensOn {
        timeline.append(
            CrossroadsEvent(kind: .opens, date: e.date, day: days(now, try requireDate(e.date)), nctId: e.nctId))
    }

    let byId = { (x: CrossroadsDoor, y: CrossroadsDoor) in compareText(x.nctId, y.nctId) < 0 }
    return CrossroadsOutcome(
        pathId: path.id, kind: path.kind, status: .ok, therapyClass: therapyClass, nctId: own,
        startDate: start.map(formatIsoDate), stopDate: stopIso, ownGroup: ownGroup, openNow: openNow,
        closed: closed.sorted(by: byId), stillOpen: stillOpen.sorted { compareText($0, $1) < 0 },
        opened: opened.sorted(by: byId), opensOn: opensOn, travel: program.flatMap { travelTo($0, input) },
        timeline: timeline)
}

/// Every path against the same screening of today. Never ranks or picks one.
public func crossroads(
    _ input: ScreenInput, _ paths: [CrossroadsPath], stopAfterMonths: Double
) throws(EngineInputError) -> CrossroadsResult {
    let before = try screen(input)
    var outcomes: [CrossroadsOutcome] = []
    for p in paths { outcomes.append(try simulatePath(input, p, stopAfterMonths: stopAfterMonths, before: before)) }
    return CrossroadsResult(
        now: input.now, stopAfterMonths: stopMonths(stopAfterMonths), openNow: openIds(before, nil), paths: outcomes)
}
