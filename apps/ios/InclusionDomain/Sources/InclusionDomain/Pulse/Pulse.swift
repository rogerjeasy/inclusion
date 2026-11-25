// Daily Pulse, deterministic half (mirror apps/web/src/domain/pulse/pulse.ts and
// apps/web/src/application/pulse/agenda.ts, and the Kotlin :domain pulse package). The triage
// engine evaluates triage-program-1 over the check-ins (its rules and its self-care tips); trends,
// weight change, the weekly Symptom Story, ECOG drift proposals and the visit-agenda items come from
// the same data. No model anywhere.

/// The tap-scale symptoms, in the order the check-in shows them.
public let pulseSymptoms: [String] = [
    "fatigue", "pain", "decreased_appetite", "nausea", "vomiting", "diarrhea", "constipation",
    "mouth_sores", "shortness_of_breath", "numbness_tingling", "chills",
]
public let pulseAttributes: [String] = ["frequency", "severity", "interference"]

/// Which PRO-CTCAE attributes each symptom is rated on (as in triage-program-1).
public let pulseSymptomAttributes: [String: [String]] = [
    "mouth_sores": ["severity", "interference"],
    "decreased_appetite": ["severity", "interference"],
    "nausea": ["frequency", "severity"],
    "vomiting": ["frequency", "severity"],
    "diarrhea": ["frequency"],
    "constipation": ["severity"],
    "shortness_of_breath": ["severity", "interference"],
    "fatigue": ["severity", "interference"],
    "pain": ["frequency", "severity", "interference"],
    "numbness_tingling": ["severity", "interference"],
    "chills": ["frequency", "severity"],
]

public let feverC = 38.0
public let minTemperatureC = 34.0
public let maxTemperatureC = 43.0

/// symptom -> attribute -> 0...4. A symptom left out was rated "none".
public typealias PulseRatings = [String: [String: Int]]

public struct PulseItem: Sendable, Equatable {
    public let symptom: String, attribute: String, value: Int, quote: String
    public init(symptom: String, attribute: String, value: Int, quote: String) {
        self.symptom = symptom; self.attribute = attribute; self.value = value; self.quote = quote
    }
}

public enum TriageLevel: String, Sendable { case RED, AMBER, GREEN }

public struct StoredTriage: Sendable, Equatable {
    public let level: TriageLevel, rules: [String], revision: Int
    public init(level: TriageLevel, rules: [String], revision: Int) { self.level = level; self.rules = rules; self.revision = revision }
}

public struct CheckIn: Sendable, Equatable {
    public var date: String
    public var at: String
    public var ratings: PulseRatings
    public var temperatureC: Double?
    public var note: String?
    public var items: [PulseItem]
    public var triage: StoredTriage?
    /// Body weight in kg, one decimal (optional; the trend goes to the visit agenda).
    public var weightKg: Double?
    public init(date: String, at: String, ratings: PulseRatings, temperatureC: Double? = nil, note: String? = nil, items: [PulseItem] = [], triage: StoredTriage? = nil, weightKg: Double? = nil) {
        self.date = date; self.at = at; self.ratings = ratings; self.temperatureC = temperatureC; self.note = note; self.items = items; self.triage = triage; self.weightKg = weightKg
    }
}

// MARK: - triage-program-1

public indirect enum TriageCondition: Sendable, Equatable {
    case temperatureAtLeast(Double)
    case scoreAtLeast(symptom: String, attribute: String, value: Int)
    case sustained(days: Int, when: TriageCondition)
    case any([TriageCondition])
    case all([TriageCondition])
}

public struct TriageCite: Sendable, Equatable { public let source: String, span: String }
public struct TriageRule: Sendable, Equatable {
    public let id: String, level: TriageLevel, when: TriageCondition, message: String, cites: [TriageCite]
}
public struct TriageSource: Sendable, Equatable { public let id: String, publisher: String, title: String, url: String }
/// A self-care tip: shown under the day's triage when `when` holds; it never changes the level.
public struct TriageTip: Sendable, Equatable {
    public let id: String, when: TriageCondition, message: String, cites: [TriageCite]
}
public struct TriageProgram: Sendable, Equatable {
    public let revision: Int, rules: [TriageRule], sources: [TriageSource]
    public var tips: [TriageTip] = []

    static func parseCites(_ x: JSONValue) -> [TriageCite] {
        (x["cites"]?.arrayValue ?? []).compactMap { c -> TriageCite? in
            guard let s = c["source"]?.stringValue, let span = c["span"]?.stringValue else { return nil }
            return TriageCite(source: s, span: span)
        }
    }

    static func condition(_ j: JSONValue?, _ depth: Int = 0) -> TriageCondition? {
        guard let j, depth <= 6, let op = j["op"]?.stringValue else { return nil }
        func int(_ k: String) -> Int? { j[k]?.finiteNumber.flatMap { $0 == $0.rounded() ? Int($0) : nil } }
        switch op {
        case "temperatureAtLeast": return j["celsius"]?.finiteNumber.map { .temperatureAtLeast($0) }
        case "scoreAtLeast":
            guard let s = j["symptom"]?.stringValue, let a = j["attribute"]?.stringValue, let v = int("value") else { return nil }
            return .scoreAtLeast(symptom: s, attribute: a, value: v)
        case "sustained":
            guard let d = int("days"), let w = condition(j["when"], depth + 1) else { return nil }
            return .sustained(days: d, when: w)
        case "any", "all":
            guard let raw = j["args"]?.arrayValue, !raw.isEmpty else { return nil }
            var args: [TriageCondition] = []
            for a in raw { guard let c = condition(a, depth + 1) else { return nil }; args.append(c) }
            return op == "any" ? .any(args) : .all(args)
        default: return nil
        }
    }

    /// A light structural check (the full gates ran before publishing); anything unexpected is nil.
    public static func parse(_ raw: JSONValue?) -> TriageProgram? {
        guard let o = raw, o["programVersion"]?.stringValue == "triage-program-1",
              let revision = o["revision"]?.finiteNumber.map({ Int($0) }),
              let rawRules = o["rules"]?.arrayValue, let rawSources = o["sources"]?.arrayValue else { return nil }
        var rules: [TriageRule] = []
        for r in rawRules {
            guard let id = r["id"]?.stringValue, let level = r["level"]?.stringValue.flatMap(TriageLevel.init(rawValue:)), level != .GREEN,
                  let message = r["message"]?.stringValue, let when = condition(r["when"]) else { return nil }
            let cites = parseCites(r)
            guard !cites.isEmpty else { return nil }
            rules.append(TriageRule(id: id, level: level, when: when, message: message, cites: cites))
        }
        let sources = rawSources.compactMap { s -> TriageSource? in
            guard let id = s["id"]?.stringValue else { return nil }
            return TriageSource(id: id, publisher: s["publisher"]?.stringValue ?? "", title: s["title"]?.stringValue ?? "", url: s["url"]?.stringValue ?? "")
        }
        var tips: [TriageTip] = []
        if let rawTips = o["tips"] {
            guard let list = rawTips.arrayValue else { return nil }
            for x in list {
                guard let id = x["id"]?.stringValue, let message = x["message"]?.stringValue, let when = condition(x["when"]) else { return nil }
                let cites = parseCites(x)
                guard !cites.isEmpty else { return nil }
                tips.append(TriageTip(id: id, when: when, message: message, cites: cites))
            }
        }
        let fever = rules.contains { r in
            if r.level == .RED, case .temperatureAtLeast(let c) = r.when { return c <= feverC }
            return false
        }
        return fever ? TriageProgram(revision: revision, rules: rules, sources: sources, tips: tips) : nil
    }

    /// The newer valid program (by revision), else `fallback`.
    public static func newest(_ fallback: TriageProgram, _ candidate: JSONValue?) -> TriageProgram {
        if let p = parse(candidate), p.revision > fallback.revision { return p }
        return fallback
    }
}

// MARK: - Numbers

private func round1(_ x: Double) -> Double { jsRound(x * 10) / 10 }
private func tenths(_ x: Double) -> Double { jsRound(x * 10) }

public func fahrenheitToCelsius(_ f: Double) -> Double { round1((f - 32) * 5 / 9) }
public func celsiusToFahrenheit(_ c: Double) -> Double { round1(c * 9 / 5 + 32) }

public func cleanTemperature(_ c: Double) -> Double? {
    guard c.isFinite else { return nil }
    let r = round1(c)
    return r >= minTemperatureC && r <= maxTemperatureC ? r : nil
}

public let minWeightKg = 20.0
public let maxWeightKg = 300.0
private let kgPerPound = 0.45359237

public func poundsToKg(_ lb: Double) -> Double { round1(lb * kgPerPound) }
public func kgToPounds(_ kg: Double) -> Double { round1(kg / kgPerPound) }

/// A plausible body weight in kg (one decimal), or nil.
public func cleanWeight(_ kg: Double) -> Double? {
    guard kg.isFinite else { return nil }
    let r = round1(kg)
    return r >= minWeightKg && r <= maxWeightKg ? r : nil
}

public func pulseScore(_ c: CheckIn?, _ symptom: String, _ attribute: String) -> Int {
    guard let v = c?.ratings[symptom]?[attribute], (0...4).contains(v) else { return 0 }
    return v
}

public func pulseWorst(_ c: CheckIn, _ symptom: String) -> Int { pulseAttributes.map { pulseScore(c, symptom, $0) }.max() ?? 0 }

public func mergeItems(_ ratings: PulseRatings, _ items: [PulseItem]) -> PulseRatings {
    var out = ratings
    for i in items { out[i.symptom, default: [:]][i.attribute] = max(out[i.symptom]?[i.attribute] ?? 0, i.value) }
    return out
}

// MARK: - Days

private func shift(_ date: String, _ days: Int) -> String {
    parseIsoDate(date).map { formatIsoDate(addDays($0, days)) } ?? date
}

public func lastDays(_ end: String, _ n: Int) -> [String] { (0..<n).map { shift(end, $0 - (n - 1)) } }

private func byDate(_ checkins: [CheckIn]) -> [String: CheckIn] {
    var m: [String: CheckIn] = [:]
    for c in checkins { if let prev = m[c.date], prev.at > c.at { continue }; m[c.date] = c }
    return m
}

// MARK: - Triage

public struct FiredRule: Sendable, Equatable { public let id: String, level: TriageLevel, message: String, cites: [TriageCite] }
/// A self-care tip whose condition holds today.
public struct ShownTip: Sendable, Equatable { public let id: String, message: String, cites: [TriageCite] }
public struct TriageResult: Sendable, Equatable {
    public let level: TriageLevel, fired: [FiredRule], revision: Int
    /// The program's self-care tips that hold today, in program order.
    public var tips: [ShownTip] = []
}

private func holds(_ cond: TriageCondition, _ date: String, _ days: [String: CheckIn], _ depth: Int) -> Bool {
    let today = days[date]
    switch cond {
    case .temperatureAtLeast(let c): return today?.temperatureC.map { tenths($0) >= tenths(c) } ?? false
    case .scoreAtLeast(let s, let a, let v): return pulseScore(today, s, a) >= v
    case .sustained(let n, let w):
        guard depth == 0 else { return false }
        return (0..<n).allSatisfy { k in let d = shift(date, -k); return days[d] != nil && holds(w, d, days, depth + 1) }
    case .any(let args): return args.contains { holds($0, date, days, depth) }
    case .all(let args): return args.allSatisfy { holds($0, date, days, depth) }
    }
}

/// Triage for the check-in on `date`, with the earlier check-ins as history.
public func triage(_ program: TriageProgram, _ checkins: [CheckIn], _ date: String) -> TriageResult {
    let days = byDate(checkins.filter { $0.date <= date })
    let fired = days[date] == nil ? [] : program.rules.filter { holds($0.when, date, days, 0) }
        .map { FiredRule(id: $0.id, level: $0.level, message: $0.message, cites: $0.cites) }
    let tips = days[date] == nil ? [] : program.tips.filter { holds($0.when, date, days, 0) }
        .map { ShownTip(id: $0.id, message: $0.message, cites: $0.cites) }
    let ordered = fired.filter { $0.level == .RED } + fired.filter { $0.level == .AMBER }
    return TriageResult(level: ordered.first?.level ?? .GREEN, fired: ordered, revision: program.revision, tips: tips)
}

// MARK: - Trends

public func symptomSeries(_ checkins: [CheckIn], _ symptom: String, _ end: String, _ n: Int) -> [Int?] {
    let days = byDate(checkins)
    return lastDays(end, n).map { d in days[d].map { pulseWorst($0, symptom) } }
}

public func temperatureSeries(_ checkins: [CheckIn], _ end: String, _ n: Int) -> [Double?] {
    let days = byDate(checkins)
    return lastDays(end, n).map { days[$0]?.temperatureC }
}

public func fatigueStreak(_ checkins: [CheckIn], _ end: String) -> Int {
    let days = byDate(checkins)
    var d = days[end] != nil ? end : shift(end, -1)
    var n = 0
    while let c = days[d], pulseScore(c, "fatigue", "severity") >= 2 { n += 1; d = shift(d, -1) }
    return n
}

/// The first and the latest weight logged in the window, and the percent lost (negative: gained).
public struct WeightChange: Sendable, Equatable { public let fromKg: Double, fromDate: String, toKg: Double, toDate: String, lossPercent: Double }

public let weightWindowDays = 30

public func weightChange(_ checkins: [CheckIn], _ end: String, _ n: Int = weightWindowDays) -> WeightChange? {
    let days = byDate(checkins)
    let weighed = lastDays(end, n).compactMap { d in days[d]?.weightKg.map { (d, $0) } }
    guard weighed.count >= 2, let first = weighed.first, let last = weighed.last else { return nil }
    return WeightChange(fromKg: first.1, fromDate: first.0, toKg: last.1, toDate: last.0, lossPercent: round1((first.1 - last.1) / first.1 * 100))
}

// MARK: - Fact drift (ECOG)

public struct DriftProposal: Sendable, Equatable { public let fact: String, value: Int, days: Int, window: Int }

public let driftWindow = 7
public let driftMinDays = 5

public func activityLimit(_ c: CheckIn) -> Int {
    max(pulseScore(c, "fatigue", "interference"), pulseScore(c, "pain", "interference"), pulseScore(c, "shortness_of_breath", "interference"))
}

public func driftProposals(_ checkins: [CheckIn], _ end: String, _ currentEcog: Int?) -> [DriftProposal] {
    let days = byDate(checkins)
    let limits = lastDays(end, driftWindow).compactMap { days[$0].map(activityLimit) }
    let at3 = limits.filter { $0 >= 3 }.count
    let at4 = limits.filter { $0 >= 4 }.count
    let proposal: (Int, Int)
    if at4 >= driftMinDays { proposal = (3, at4) } else if at3 >= driftMinDays { proposal = (2, at3) } else { return [] }
    if let e = currentEcog, e >= proposal.0 { return [] }
    return [DriftProposal(fact: "ecog", value: proposal.0, days: proposal.1, window: driftWindow)]
}

// MARK: - Weekly Symptom Story

public struct StorySymptom: Sendable, Equatable { public let symptom: String, values: [Int?], worst: Int, daysAtLeast2: Int }
public struct StoryTemperature: Sendable, Equatable { public let values: [Double?], max: Double?, feverDays: Int }
public struct SymptomStory: Sendable, Equatable {
    public let from: String, to: String, days: [String], logged: Int, symptoms: [StorySymptom], temperature: StoryTemperature, red: Int, amber: Int
}

public func symptomStory(_ checkins: [CheckIn], _ end: String, _ n: Int = driftWindow) -> SymptomStory {
    let days = lastDays(end, n)
    let map = byDate(checkins)
    let inWeek = days.compactMap { map[$0] }
    var ranked: [(index: Int, symptom: StorySymptom)] = []
    for (i, s) in pulseSymptoms.enumerated() {
        let values: [Int?] = symptomSeries(checkins, s, end, n)
        let rated: [Int] = values.compactMap { $0 }
        let worst: Int = rated.max() ?? 0
        if worst == 0 { continue }
        let atLeast2: Int = rated.filter { $0 >= 2 }.count
        ranked.append((i, StorySymptom(symptom: s, values: values, worst: worst, daysAtLeast2: atLeast2)))
    }
    ranked.sort { a, b in
        if a.symptom.worst != b.symptom.worst { return a.symptom.worst > b.symptom.worst }
        if a.symptom.daysAtLeast2 != b.symptom.daysAtLeast2 { return a.symptom.daysAtLeast2 > b.symptom.daysAtLeast2 }
        return a.index < b.index
    }
    let symptoms: [StorySymptom] = ranked.map(\.symptom)
    let temps = temperatureSeries(checkins, end, n)
    let measured = temps.compactMap { $0 }
    let feverDays: Int = measured.filter { tenths($0) >= tenths(feverC) }.count
    let temperature = StoryTemperature(values: temps, max: measured.max(), feverDays: feverDays)
    let red: Int = inWeek.filter { $0.triage?.level == .RED }.count
    let amber: Int = inWeek.filter { $0.triage?.level == .AMBER }.count
    return SymptomStory(from: days.first ?? end, to: end, days: days, logged: inWeek.count, symptoms: symptoms, temperature: temperature, red: red, amber: amber)
}

// MARK: - Visit agenda (Visit Loop contract)

/// One item for the visit agenda (mirror apps/web/src/application/patient/agendaContribution.ts).
public struct PulseAgendaItem: Sendable, Equatable {
    public enum Kind: String, Sendable { case symptom, result, unknown, door }
    public enum Param: Sendable, Equatable { case number(Double), text(String) }
    public let id: String
    public let kind: Kind
    /// 0 (for the record) to 3 (call before the visit).
    public let urgency: Int
    /// A catalog key with dots, e.g. pulse.agenda.fever (the string catalog uses "_").
    public let messageKey: String
    public let params: [String: Param]
    public let sourceRef: String
}

public let agendaWindowDays = 14
public let activityStreakDays = 3
/// Weight lost (percent) before the agenda raises it: CTCAE grade 1 starts at 5%, grade 2 at 10%.
public let weightLossPercent = 5.0
public let weightLossSoonerPercent = 10.0

public func pulseAgendaItems(_ checkins: [CheckIn], _ now: String) -> [PulseAgendaItem] {
    let today = String(now.prefix(10))
    let window = Set(lastDays(today, agendaWindowDays))
    let recent = checkins.filter { window.contains($0.date) }.sorted { $0.date < $1.date }
    var out: [PulseAgendaItem] = []
    let fevers = recent.filter { c in c.temperatureC.map { jsRound($0 * 10) >= feverC * 10 } ?? false }
    if let last = fevers.last {
        out.append(PulseAgendaItem(id: "pulse-fever", kind: .symptom, urgency: 3, messageKey: "pulse.agenda.fever",
                                      params: ["days": .number(Double(fevers.count)), "max": .number(fevers.compactMap(\.temperatureC).max() ?? 0), "date": .text(last.date)],
                                      sourceRef: "pulse:checkin:\(last.date)"))
    }
    for s in pulseSymptoms {
        let rated = recent.map { pulseWorst($0, s) }
        let days = rated.filter { $0 >= 2 }.count
        if days == 0 { continue }
        out.append(PulseAgendaItem(id: "pulse-symptom-\(s)", kind: .symptom, urgency: (rated.max() ?? 0) >= 3 ? 2 : 1,
                                      messageKey: "pulse.agenda.symptoms.\(s)", params: ["days": .number(Double(days)), "window": .number(Double(agendaWindowDays))],
                                      sourceRef: "pulse:symptom:\(s)"))
    }
    if let w = weightChange(checkins, today), w.lossPercent >= weightLossPercent {
        out.append(PulseAgendaItem(id: "pulse-weight", kind: .symptom, urgency: w.lossPercent >= weightLossSoonerPercent ? 2 : 1, messageKey: "pulse.agenda.weight",
                                      params: ["percent": .number(w.lossPercent), "from": .number(w.fromKg), "to": .number(w.toKg), "date": .text(w.fromDate), "window": .number(Double(weightWindowDays))],
                                      sourceRef: "pulse:trend:weight"))
    }
    let streak = fatigueStreak(checkins, today)
    if streak >= activityStreakDays {
        out.append(PulseAgendaItem(id: "pulse-activity", kind: .unknown, urgency: 1, messageKey: "pulse.agenda.activity",
                                      params: ["days": .number(Double(streak))], sourceRef: "pulse:trend:activity"))
    }
    // Stable: equal urgency keeps the order above.
    return out.enumerated().sorted { a, b in a.element.urgency != b.element.urgency ? a.element.urgency > b.element.urgency : a.offset < b.offset }.map(\.element)
}
