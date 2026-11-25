// Patient state (the web's vault JSON), screening orchestrator, Door Check, brief and care-team
// answers, and trial-list decisions (mirror apps/web/src/application and Android :application).
import Foundation
import InclusionDomain
import InclusionRecords

// MARK: - Patient state

public struct TravelProfile: Sendable, Equatable { public var zip: String; public var radiusKm: Int; public var lat: Double; public var lon: Double }
public enum SourceKind: String, Sendable { case SAMPLE, FILE, PORTAL, NOTE, PHOTO, CARE_TEAM }
public struct SourceRecord: Sendable, Equatable { public let kind: SourceKind; public let label: String; public let at: String; public let facts: Int }
public struct SharedBrief: Sendable, Equatable { public let id: String, key: String, createdAt: String, expiresAt: String; public var reviewedAt: String? }
public struct WatchChange: Sendable, Equatable { public let nctId: String; public let from: MatchGroup?; public let to: MatchGroup; public let bundleVersion: Int; public let at: String }
public struct ScreeningRecord: Sendable, Equatable { public let at: String, trials: Int, judgedOnDevice: Int, judgedInCloud: Int, unknown: Int; public let bundleVersion: Int? }

public struct PatientState: Sendable, Equatable {
    public var facts: FactStore = [:]
    public var travel: TravelProfile?
    public var privacy: PrivacyMode = .DEVICE_ONLY
    public var cloudConsentAt: String?
    public var verdicts: Verdicts = [:]
    /// Where each verdict came from, keyed like `verdicts` (empty for older records).
    public var verdictBy: VerdictSources = [:]
    /// The model that prepared a demo's answers in advance (the demo pack), for their label.
    public var preparedBy: String?
    public var sources: [SourceRecord] = []
    public var saved: [String] = []
    public var trialNotes: [String: String] = [:]
    public var shares: [SharedBrief] = []
    public var lastGroups: [String: MatchGroup]?
    public var lastBundleVersion: Int?
    public var changes: [WatchChange] = []
    public var lastScreening: ScreeningRecord?
    public var airplaneOffered = false
    public var autoWipeDays: Int?
    public var lastUsedAt: String?
    public var sampleId: String?
    /// Criteria Pressure Map (ECO-02): opt-in, last report, and the permanent randomized answers.
    public var pressureOptIn = false
    public var pressureSentAt: String?
    public var pressureMemo: [String: String] = [:]
    /// Eligibility Calendar reminders (MAT-07): NCT ID to the date it may be possible from.
    public var reminders: [String: String] = [:]
    /// A screening was started and has not finished (MAT-13): it resumes on its own.
    public var screeningPending = false
    /// Groups before the latest bundle (TRI-06), to say whether an amended trial's group changed.
    public var previousGroups: [String: MatchGroup]?
    /// Saved Crossroads scenarios (paths only, never results).
    public var crossroads: [CrossroadsScenario] = []
    /// The Crossroads table chosen for the brief (Keep-doors-open section), same JSON as the web.
    public var crossroadsBrief: JSONValue?
    /// Visit Loop: visits, After-Visit Summaries and proactive Door Check alerts.
    public var visitLoop = VisitLoopState()
    /// Results Before the Call: the results inbox, its history and calm mode.
    public var results: ResultsVault?
    /// Daily Pulse, in the web's JSON shape (read and written through PulseJSON).
    public var pulse: JSONValue?
    public init() {}
}

public let PATIENT_KEY = "patient"

public func shouldAutoWipe(_ s: PatientState, nowIso: String) -> Bool {
    guard let days = s.autoWipeDays, let last = s.lastUsedAt.flatMap(iso), let now = iso(nowIso) else { return false }
    return now.timeIntervalSince(last) > Double(days) * 86_400
}

func iso(_ s: String) -> Date? {
    let f = ISO8601DateFormatter()
    if let d = f.date(from: s) { return d }
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: s)
}

public func watchChanges(_ previous: [String: MatchGroup]?, _ next: [String: MatchGroup], version: Int, at: String) -> [WatchChange] {
    guard let previous else { return [] }
    let rank: [MatchGroup: Int] = [.notAMatch: 0, .needsConversation: 1, .possibleMatch: 2]
    return next.compactMap { id, to -> WatchChange? in
        if to == .notAMatch { return nil }
        guard let from = previous[id] else { return WatchChange(nctId: id, from: nil, to: to, bundleVersion: version, at: at) }
        return rank[to]! > rank[from]! ? WatchChange(nctId: id, from: from, to: to, bundleVersion: version, at: at) : nil
    }.sorted { $0.nctId < $1.nctId }
}

public enum PatientJSON {
    public static func encode(_ s: PatientState) -> JSONValue {
        var o: [String: JSONValue] = [
            "v": 1, "facts": RecordsJSON.store(s.facts), "privacy": .string(s.privacy.rawValue),
            "verdicts": .object(s.verdicts.mapValues { .string($0.rawValue) }),
            "sources": .array(s.sources.map { .object(["kind": .string($0.kind.rawValue), "label": .string($0.label), "at": .string($0.at), "facts": .number(Double($0.facts))]) }),
            "saved": .array(s.saved.map { .string($0) }),
            "trialNotes": .object(s.trialNotes.mapValues { .string($0) }),
            "shares": .array(s.shares.map { b in
                var x: [String: JSONValue] = ["id": .string(b.id), "key": .string(b.key), "createdAt": .string(b.createdAt), "expiresAt": .string(b.expiresAt)]
                if let r = b.reviewedAt { x["reviewedAt"] = .string(r) }
                return .object(x)
            }),
            "changes": .array(s.changes.map { .object(["nctId": .string($0.nctId), "from": .string($0.from?.rawValue ?? "NEW"), "to": .string($0.to.rawValue), "bundleVersion": .number(Double($0.bundleVersion)), "at": .string($0.at)]) }),
            "autoWipeDays": s.autoWipeDays.map { .number(Double($0)) } ?? .null,
            "travel": s.travel.map { .object(["zip": .string($0.zip), "radiusKm": .number(Double($0.radiusKm)), "lat": .number($0.lat), "lon": .number($0.lon)]) } ?? .null,
        ]
        if let v = s.cloudConsentAt { o["cloudConsentAt"] = .string(v) }
        if !s.verdictBy.isEmpty { o["verdictBy"] = .object(s.verdictBy.mapValues { .string($0.rawValue) }) }
        if let v = s.preparedBy { o["preparedBy"] = .string(v) }
        if let g = s.lastGroups { o["lastGroups"] = .object(g.mapValues { .string($0.rawValue) }) }
        if let v = s.lastBundleVersion { o["lastBundleVersion"] = .number(Double(v)) }
        if let r = s.lastScreening {
            o["lastScreening"] = .object(["at": .string(r.at), "trials": .number(Double(r.trials)), "judgedOnDevice": .number(Double(r.judgedOnDevice)),
                                          "judgedInCloud": .number(Double(r.judgedInCloud)), "unknown": .number(Double(r.unknown)), "bundleVersion": r.bundleVersion.map { .number(Double($0)) } ?? .null])
        }
        if s.airplaneOffered { o["airplaneOffered"] = true }
        if let v = s.lastUsedAt { o["lastUsedAt"] = .string(v) }
        if let v = s.sampleId { o["sampleId"] = .string(v) }
        if !s.crossroads.isEmpty { o["crossroads"] = .array(s.crossroads.map(scenarioJSON)) }
        if let b = s.crossroadsBrief { o["crossroadsBrief"] = b }
        if s.pressureOptIn { o["pressureOptIn"] = true }
        if let v = s.pressureSentAt { o["pressureSentAt"] = .string(v) }
        if !s.pressureMemo.isEmpty { o["pressureMemo"] = .object(s.pressureMemo.mapValues { .string($0) }) }
        if !s.reminders.isEmpty { o["reminders"] = .object(s.reminders.mapValues { .string($0) }) }
        if s.screeningPending { o["screeningPending"] = true }
        if let g = s.previousGroups { o["previousGroups"] = .object(g.mapValues { .string($0.rawValue) }) }
        if s.visitLoop != VisitLoopState() { o["visitLoop"] = VisitLoopJSON.encode(s.visitLoop) }
        if let r = s.results, let j = ResultsJSON.encode(r) { o["results"] = j }
        if let p = s.pulse { o["pulse"] = p }
        return .object(o)
    }

    /// Narrows what came out of the vault; an older or damaged record becomes a fresh start.
    public static func decode(_ raw: JSONValue?) -> PatientState {
        guard let o = raw, o["v"]?.finiteNumber == 1, o["facts"]?.objectValue != nil else { return PatientState() }
        func int(_ j: JSONValue?) -> Int? { j?.finiteNumber.map { Int($0) } }
        var s = PatientState()
        s.facts = RecordsJSON.storeOf(o["facts"])
        if let t = o["travel"], let zip = t["zip"]?.stringValue { s.travel = TravelProfile(zip: zip, radiusKm: int(t["radiusKm"]) ?? 0, lat: t["lat"]?.finiteNumber ?? 0, lon: t["lon"]?.finiteNumber ?? 0) }
        s.cloudConsentAt = o["cloudConsentAt"]?.stringValue
        s.privacy = o["privacy"]?.stringValue == "CLOUD_BACKUP" && s.cloudConsentAt != nil ? .CLOUD_BACKUP : .DEVICE_ONLY
        s.verdicts = (o["verdicts"]?.objectValue ?? [:]).compactMapValues { $0.stringValue.flatMap(Verdict.init(rawValue:)) }
        s.verdictBy = (o["verdictBy"]?.objectValue ?? [:]).compactMapValues { $0.stringValue.flatMap(VerdictSource.init(rawValue:)) }
        s.preparedBy = o["preparedBy"]?.stringValue
        s.sources = (o["sources"]?.arrayValue ?? []).compactMap { j in
            SourceKind(rawValue: j["kind"]?.stringValue ?? "").map { SourceRecord(kind: $0, label: j["label"]?.stringValue ?? "", at: j["at"]?.stringValue ?? "", facts: int(j["facts"]) ?? 0) }
        }
        s.saved = o["saved"]?.members ?? []
        s.trialNotes = (o["trialNotes"]?.objectValue ?? [:]).compactMapValues(\.stringValue)
        s.shares = (o["shares"]?.arrayValue ?? []).compactMap { j in
            guard let id = j["id"]?.stringValue, let key = j["key"]?.stringValue else { return nil }
            return SharedBrief(id: id, key: key, createdAt: j["createdAt"]?.stringValue ?? "", expiresAt: j["expiresAt"]?.stringValue ?? "", reviewedAt: j["reviewedAt"]?.stringValue)
        }
        s.lastGroups = o["lastGroups"]?.objectValue?.compactMapValues { $0.stringValue.flatMap(MatchGroup.init(rawValue:)) }
        s.lastBundleVersion = int(o["lastBundleVersion"])
        s.changes = (o["changes"]?.arrayValue ?? []).compactMap { j in
            guard let id = j["nctId"]?.stringValue, let to = j["to"]?.stringValue.flatMap(MatchGroup.init(rawValue:)) else { return nil }
            return WatchChange(nctId: id, from: j["from"]?.stringValue.flatMap(MatchGroup.init(rawValue:)), to: to, bundleVersion: int(j["bundleVersion"]) ?? 0, at: j["at"]?.stringValue ?? "")
        }
        if let r = o["lastScreening"] {
            s.lastScreening = ScreeningRecord(at: r["at"]?.stringValue ?? "", trials: int(r["trials"]) ?? 0, judgedOnDevice: int(r["judgedOnDevice"]) ?? 0,
                                              judgedInCloud: int(r["judgedInCloud"]) ?? 0, unknown: int(r["unknown"]) ?? 0, bundleVersion: int(r["bundleVersion"]))
        }
        s.airplaneOffered = o["airplaneOffered"] == true
        s.autoWipeDays = int(o["autoWipeDays"])
        s.lastUsedAt = o["lastUsedAt"]?.stringValue
        s.sampleId = o["sampleId"]?.stringValue
        s.crossroads = parseScenarios(o["crossroads"])
        if case .object? = o["crossroadsBrief"] { s.crossroadsBrief = o["crossroadsBrief"] }
        s.pressureOptIn = o["pressureOptIn"] == true
        s.pressureSentAt = o["pressureSentAt"]?.stringValue
        s.pressureMemo = (o["pressureMemo"]?.objectValue ?? [:]).compactMapValues { $0.stringValue.flatMap { PressureCategory(rawValue: $0)?.rawValue } }
        s.reminders = (o["reminders"]?.objectValue ?? [:]).compactMapValues(\.stringValue)
        s.screeningPending = o["screeningPending"] == true
        s.previousGroups = o["previousGroups"]?.objectValue?.compactMapValues { $0.stringValue.flatMap(MatchGroup.init(rawValue:)) }
        s.visitLoop = VisitLoopJSON.decode(o["visitLoop"])
        s.results = ResultsJSON.decode(o["results"])
        if let p = o["pulse"], p.objectValue != nil { s.pulse = p }
        return s
    }
}

// MARK: - Screening orchestrator

public struct ScreeningStats: Sendable, Equatable {
    public let trials, excluded, shortlisted, questions, judgedOnDevice, judgedInCloud, unknown: Int
    public let rulesOnly: Bool
    /// Soft questions answered by rules before any model call (never sent to a judge).
    public var settledByRules = 0
    /// Of judgedInCloud: questions a device answered badly, asked again in the cloud.
    public var retriedInCloud: Int? = nil
    /// On-device audit: definite device answers asked again on the device.
    public var audited: Int? = nil
    /// Of audited: answers the audit did not confirm, turned into Unknown (or retried in the cloud).
    public var auditDropped: Int? = nil
    /// Hearth: questions answered on a trusted family device (end to end encrypted).
    public var judgedOnFamily: Int? = nil
    /// Demo only: questions answered in advance by the demo pack (no model call at all).
    public var prepared: Int? = nil
    /// Demo only: no pack is published for this trial list yet (as opposed to edited facts).
    public var packMissing: Bool? = nil
}

public enum ScreeningEvent: Sendable, Equatable {
    case rules(trials: Int, shortlisted: Int)
    case judge(done: Int, total: Int, source: InferenceSource?)
    case done(ScreeningStats)
}

public struct ScreeningOutput: Sendable {
    public let results: ScreeningResults
    public let verdicts: Verdicts
    public let stats: ScreeningStats
    /// Where each verdict this run added came from.
    public let sources: VerdictSources
    /// The qhashes this screening settled by rules, sorted (their verdicts are in `verdicts`).
    public let settledByRules: [String]
}

/**
 Hybrid retry: with the cloud backup on, a question a device answered badly goes to the cloud.
 Badly means the fail-closed validator rejected the answer (or there is none), or the model said
 Unknown although every fact the question needs is known (the cloud model may still settle it).
 */
public func needsCloudRetry(_ v: ValidatedVerdict?, _ q: JudgeQuestion, _ summary: DeidentifiedSummary) -> Bool {
    guard let v else { return true }
    if v.reason == .accepted { return false }
    if v.reason != .modelUnknown { return true }
    if q.facts.isEmpty { return false }
    let known = Set(summary.lines.filter { !$0.unknown }.map(\.factId))
    return q.facts.allSatisfy { known.contains($0) }
}

/// Rules over every trial, then the shortlist's soft questions to the judge (≤5 per call) from the
/// de-identified summary only; every reply passes the fail-closed validator; checkpoint each batch.
/// Before any of that, the soft questions rules can settle (ECOG, lab thresholds, age; the domain's
/// settler) are answered without a model. With the cloud backup on, what a device answered badly is
/// asked once more in the cloud (mirror apps/web/src/application/patient/screening.ts). Every definite
/// answer this device gave is audited on the device first (never a family device's or the cloud's).
public func runScreening(
    facts: Facts, programs: [CriteriaProgram], profile: LocationProfile?, verdicts start: Verdicts, now: String,
    mode: @escaping @Sendable () async -> PrivacyMode, judge: JudgePort, shortlistSize: Int? = nil, batchSize: Int? = nil, rounds: Int = 2,
    onEvent: @escaping @Sendable (ScreeningEvent) async -> Void = { _ in },
    onCheckpoint: @escaping @Sendable (Verdicts) async -> Void = { _ in },
    onJudged: @escaping @Sendable (JudgeResult, [ValidatedVerdict]) async -> Void = { _, _ in }
) async throws -> ScreeningOutput {
    func run(_ v: Verdicts) throws -> ScreeningResults {
        try screen(ScreenInput(facts: facts, trials: programs, profile: profile, verdicts: v, now: now, shortlistSize: shortlistSize))
    }
    // Rules first: settled questions never reach a model. A rule's answer replaces only a cached
    // Unknown (a model that couldn't tell), never a cached Applies or Does not apply.
    let settled = settleQuestions(programs, facts, start, now)
    let settledByRules = settled.keys.sorted { compareText($0, $1) < 0 }
    var verdicts = start.merging(settled) { _, rule in rule }
    var sources: VerdictSources = [:]
    for q in settledByRules { sources[q] = .RULES }
    func record(_ validated: [ValidatedVerdict], _ from: VerdictSource) {
        for v in validated where v.cacheable { sources[v.qhash] = from }
    }
    var results = try run(verdicts)
    await onEvent(.rules(trials: programs.count, shortlisted: results.shortlist.count))
    let summary = try summarize(facts, now)
    var questions = 0, onDevice = 0, inCloud = 0, onFamily = 0, unknown = 0, retried = 0, audited = 0, auditDropped = 0
    var rulesOnly = false
    for _ in 0..<rounds where !rulesOnly && !Task.isCancelled {
        let batches = planJudging(results, programs, verdicts, batchSize: batchSize)
        if batches.isEmpty { break }
        let total = batches.reduce(0) { $0 + $1.questions.count }
        var done = 0
        for batch in batches {
            if Task.isCancelled { break }
            let m = await mode()
            let r = await judge.judge(summary, batch, m)
            if case .error(.sdk) = r.reply, r.source == nil, done == 0, questions == 0 { rulesOnly = true; break }
            var validated = validateJudgeReply(r.reply, batch, summary)
            await onJudged(r, validated)
            let viaFamily = r.rung == .FAMILY_DEVICE
            // On-device audit: every definite answer a device gave is asked again, one at a time,
            // with the stricter audit prompt; it stays only if both readings agree (fail closed).
            // This device asks its own model. A family device that ran the audit sent its readings
            // with its answers (a definite answer it sent none for becomes Unknown).
            var failedReply = false
            if case .error = r.reply { failedReply = true }
            let familyAudits = viaFamily && !failedReply ? r.audits : nil
            if familyAudits != nil || (r.source == .ON_DEVICE && !viaFamily) {
                var checked: [String: ValidatedVerdict] = [:]
                for q in auditTargets(validated, batch) {
                    if Task.isCancelled { break }
                    let reading: Verdict?
                    if let familyAudits {
                        reading = familyAudits[q.qhash].flatMap(readAuditReply)
                    } else {
                        // nil: this judge has no on-device audit, so its answers are not audited.
                        guard let a = await judge.audit(summary, q) else { break }
                        reading = a.source == .ON_DEVICE ? readAuditReply(a.reply) : nil
                    }
                    guard let first = validated.first(where: { $0.qhash == q.qhash }) else { continue }
                    let second = applyAudit(first, reading)
                    audited += 1
                    if second != first { auditDropped += 1 }
                    checked[q.qhash] = second
                }
                validated = validated.map { checked[$0.qhash] ?? $0 }
            }
            verdicts = mergeVerdicts(verdicts, validated)
            questions += batch.questions.count
            done += batch.questions.count
            var failed = false
            if case .error = r.reply { failed = true }
            if viaFamily && !failed { onFamily += batch.questions.count }
            else if r.source == .ON_DEVICE { onDevice += batch.questions.count }
            if r.source == .IN_CLOUD { inCloud += batch.questions.count }
            if let source = r.source { record(validated, viaFamily ? .FAMILY_DEVICE : source == .IN_CLOUD ? .IN_CLOUD : .ON_DEVICE) }
            // Hybrid: what a device answered badly goes to the cloud, when the patient allowed it.
            if m == .CLOUD_BACKUP, r.source == .ON_DEVICE || viaFamily {
                let byHash = Dictionary(validated.map { ($0.qhash, $0) }, uniquingKeysWith: { a, _ in a })
                let again = batch.questions.filter { needsCloudRetry(byHash[$0.qhash], $0, summary) }
                if !again.isEmpty, !Task.isCancelled {
                    let sub = JudgeBatch(questions: again.enumerated().map { i, q in
                        JudgeQuestion(label: "q\(i + 1)", qhash: q.qhash, question: q.question, facts: q.facts)
                    })
                    // The dial is re-read on every call: switching it off stops the cloud at once.
                    let r2 = await judge.judge(summary, sub, await mode(), options: JudgeOptions(cloud: true))
                    if r2.source == .IN_CLOUD {
                        let v2 = validateJudgeReply(r2.reply, sub, summary)
                        await onJudged(r2, v2)
                        verdicts = mergeVerdicts(verdicts, v2)
                        record(v2, .IN_CLOUD)
                        inCloud += sub.questions.count
                        retried += sub.questions.count
                        let fixed = Dictionary(v2.filter(\.cacheable).map { ($0.qhash, $0) }, uniquingKeysWith: { a, _ in a })
                        validated = validated.map { fixed[$0.qhash] ?? $0 }
                    }
                }
            }
            unknown += validated.filter { $0.verdict == .unknown }.count
            await onCheckpoint(verdicts)
            await onEvent(.judge(done: done, total: total, source: r.source))
        }
        results = try run(verdicts)
    }
    var stats = ScreeningStats(trials: programs.count, excluded: results.excluded.count, shortlisted: results.shortlist.count, questions: questions,
                               judgedOnDevice: onDevice, judgedInCloud: inCloud, unknown: unknown, rulesOnly: rulesOnly)
    stats.settledByRules = settledByRules.count
    if retried > 0 { stats.retriedInCloud = retried }
    if audited > 0 { stats.audited = audited; stats.auditDropped = auditDropped }
    if onFamily > 0 { stats.judgedOnFamily = onFamily }
    await onEvent(.done(stats))
    return ScreeningOutput(results: results, verdicts: verdicts, stats: stats, sources: sources, settledByRules: settledByRules)
}

// MARK: - Door Check

public struct DoorCheckItem: Sendable, Equatable { public let nctId: String; public let title: String; public let spans: [String] }
public struct DoorCheckSummary: Sendable, Equatable {
    public let label: String, therapyClass: String
    public let closes: [DoorCheckItem], opens: [DoorCheckItem]
    public let shifts: Int, before: Int
}
public enum DoorCheckQuery: Sendable { case drug(String), therapyClass(String) }

public func runDoorCheck(_ input: ScreenInput, _ q: DoorCheckQuery, drugs: DrugTable, currentOpen: Int, newLine: Bool = true) -> DoorCheckSummary? {
    let resolved: (String, String)?
    switch q {
    case .therapyClass(let c): resolved = (c, c)
    case .drug(let t): resolved = drugs.find(t).map { ($0.name, $0.primaryClass) }
    }
    guard let (label, cls) = resolved, let r = try? doorCheck(input, TreatmentPlan(therapyClass: cls, newMetastaticLine: newLine)) else { return nil }
    let byId = Dictionary(input.trials.map { ($0.nctId, $0) }, uniquingKeysWith: { a, _ in a })
    func item(_ c: DoorChange) -> DoorCheckItem {
        let p = byId[c.nctId]
        return DoorCheckItem(nctId: c.nctId, title: p?.title ?? c.nctId, spans: (p?.hard ?? []).filter { c.criteria.contains($0.id) }.map(\.span))
    }
    // Only changes caused by deterministic rules count; a dropped AI verdict is not a door opening.
    func deterministic(_ c: DoorChange) -> Bool {
        let hard = Set((byId[c.nctId]?.hard ?? []).map(\.id))
        return !c.criteria.isEmpty && c.criteria.allSatisfy { hard.contains($0) }
    }
    return DoorCheckSummary(label: label, therapyClass: cls, closes: r.closes.filter(deterministic).map(item), opens: r.opens.filter(deterministic).map(item),
                            shifts: r.shifts.count, before: currentOpen)
}

// MARK: - Brief and answers (same JSON as the web viewer reads)

public struct BriefQuestion: Sendable, Equatable {
    public let fact: String; public let settles: Int; public let openIn: Int?
    /// REC-10: the records disagree on this fact; the question asks which value is right.
    public var conflict = false
    public init(fact: String, settles: Int, openIn: Int?, conflict: Bool = false) { self.fact = fact; self.settles = settles; self.openIn = openIn; self.conflict = conflict }
}

/// The ranked questions (CARE-04). Facts the records disagree on come first (REC-10): until the
/// person or their care team chooses, those facts are unknown to every trial.
public func careTeamQuestions(_ results: ScreeningResults, _ impacts: [FactImpact], known: Set<String>, conflicts: [String] = [], max: Int = 10) -> [BriefQuestion] {
    let disputed = conflicts.filter { !known.contains($0) }
    var out = disputed.map { f in BriefQuestion(fact: f, settles: impacts.first { $0.fact == f }?.settles ?? 0, openIn: nil, conflict: true) }
    out += impacts.filter { !disputed.contains($0.fact) }.map { BriefQuestion(fact: $0.fact, settles: $0.settles, openIn: nil) }
    let seen = Set(out.map(\.fact))
    var order: [String] = [], counts: [String: Int] = [:]
    for t in results.trials where t.group == .needsConversation {
        var facts: [String] = []
        for c in t.criteria where c.outcome == .open { facts += c.unknownFacts + (c.source == .soft ? c.facts : []) }
        for f in Set(facts) where !known.contains(f) && !seen.contains(f) && FactCatalog.def(f)?.kind != .set {
            if counts[f] == nil { order.append(f) }
            counts[f, default: 0] += 1
        }
    }
    let rest = order.sorted { a, b in counts[a]! != counts[b]! ? counts[a]! > counts[b]! : (FactCatalog.def(a)?.n ?? 0) < (FactCatalog.def(b)?.n ?? 0) }
        .map { BriefQuestion(fact: $0, settles: 0, openIn: counts[$0]) }
    out += rest
    return Array(out.prefix(max))
}

public func buildBrief(facts: FactStore, results: ScreeningResults, programs: [CriteriaProgram], impacts: [FactImpact], calendar: [CalendarEntry],
                       doorChecks: [DoorCheckSummary], createdAt: String, bundleVersion: Int?, crossroads: JSONValue? = nil) -> JSONValue {
    let byId = Dictionary(programs.map { ($0.nctId, $0) }, uniquingKeysWith: { a, _ in a })
    let confirmed = facts.values.filter { $0.status == .CONFIRMED }.sorted { (FactCatalog.def($0.id)?.n ?? 0) < (FactCatalog.def($1.id)?.n ?? 0) }
    let factJSON: [JSONValue] = confirmed.map { f in
        var o: [String: JSONValue] = ["id": .string(f.id), "value": f.value, "source": .string(f.source.document.rawValue), "method": .string(f.method.rawValue)]
        if let q = f.candidate.qualifier { o["qualifier"] = .string(q) }
        if let d = f.candidate.observedAt { o["observedAt"] = .string(d) }
        if let q = f.source.quote { o["quote"] = .string(String(q.prefix(200))) }
        return .object(o)
    }
    let trials: [JSONValue] = results.trials.filter { $0.group != .notAMatch }.prefix(15).compactMap { t in
        guard let p = byId[t.nctId] else { return nil }
        let open = Set(t.openKey + t.openOther)
        var o: [String: JSONValue] = ["nctId": .string(t.nctId), "title": .string(p.title), "group": .string(t.group.rawValue),
                                      "phase": .array(p.phase.map { .string($0.rawValue) }), "distanceKm": t.distanceKm.map { .number($0) } ?? .null,
                                      "open": .array(t.criteria.filter { open.contains($0.id) }.prefix(6).map { .string($0.span) })]
        if let i = t.nearestSite, i < p.sites.count {
            let s = p.sites[i]
            var site: [String: JSONValue] = ["facility": .string(s.facility), "city": .string(s.city)]
            if let st = s.state { site["state"] = .string(st) }
            if let ph = s.contact?.phone { site["phone"] = .string(ph) }
            o["site"] = .object(site)
        }
        return .object(o)
    }
    let conflicts = facts.values.filter { !$0.conflicts.isEmpty }.map(\.id).sorted { (FactCatalog.def($0)?.n ?? 0) < (FactCatalog.def($1)?.n ?? 0) }
    let questions: [JSONValue] = careTeamQuestions(results, impacts, known: Set(confirmed.map(\.id)), conflicts: conflicts).map { q in
        var o: [String: JSONValue] = ["fact": .string(q.fact), "settles": .number(Double(q.settles))]
        if let n = q.openIn { o["openIn"] = .number(Double(n)) }
        if q.conflict { o["conflict"] = true }
        return .object(o)
    }
    func items(_ xs: [DoorCheckItem]) -> JSONValue { .array(xs.map { .object(["nctId": .string($0.nctId), "title": .string($0.title), "spans": .array($0.spans.map { .string($0) })]) }) }
    var brief: [String: JSONValue] = [
        "v": 1, "createdAt": .string(createdAt), "facts": .array(factJSON), "trials": .array(trials), "questions": .array(questions),
        "calendar": .array(calendar.prefix(10).map { .object(["nctId": .string($0.nctId), "date": .string($0.date)]) }),
        "doorChecks": .array(doorChecks.prefix(3).map { .object(["label": .string($0.label), "therapyClass": .string($0.therapyClass), "closes": items($0.closes),
                                                                 "opens": items($0.opens), "shifts": .number(Double($0.shifts)), "before": .number(Double($0.before))]) }),
        "bundleVersion": bundleVersion.map { .number(Double($0)) } ?? .null,
    ]
    // Crossroads: the Keep-doors-open section, when the patient added it.
    if let crossroads { brief["crossroads"] = crossroads }
    return .object(brief)
}

public struct CareTeamAnswer: Sendable, Equatable { public let fact: String; public let value: JSONValue; public let observedAt: String? }
public struct CareTeamReply: Sendable, Equatable { public let answers: [CareTeamAnswer]; public let note: String?; public let answeredAt: String }

private func isIsoDate(_ s: String) -> Bool { (try? #/^\d{4}-\d{2}-\d{2}$/#.wholeMatch(in: s)) != nil }

/// Validates one answer against the fact catalog: an answer that doesn't fit is dropped.
public func validAnswer(_ a: JSONValue) -> CareTeamAnswer? {
    guard let fact = a["fact"]?.stringValue, let def = FactCatalog.def(fact), let v = a["value"] else { return nil }
    let date = a["observedAt"]?.stringValue.flatMap { isIsoDate($0) ? $0 : nil }
    switch def.kind {
    case .enum: guard let s = v.stringValue, def.domain.contains(s) else { return nil }
    case .boolean: guard case .bool = v else { return nil }
    case .integer, .number:
        guard let n = v.finiteNumber, def.kind == .number || n.rounded() == n else { return nil }
        if let lo = def.minimum, n < lo { return nil }
        if let hi = def.maximum, n > hi { return nil }
    case .date: guard let s = v.stringValue, isIsoDate(s) else { return nil }
    case .set: return nil
    }
    return CareTeamAnswer(fact: fact, value: v, observedAt: date)
}

public func parseReply(_ raw: JSONValue) -> CareTeamReply? {
    guard raw["v"]?.finiteNumber == 1, let list = raw["answers"]?.arrayValue else { return nil }
    let note = raw["note"]?.stringValue.flatMap { $0.trimmingCharacters(in: .whitespaces).isEmpty ? nil : String($0.prefix(1000)) }
    return CareTeamReply(answers: Array(list.compactMap(validAnswer).prefix(40)), note: note, answeredAt: raw["answeredAt"]?.stringValue ?? "")
}

// MARK: - Trial list decisions

public let EXPECTED_SCHEMA = "facts-onc-1"
public let MANIFEST_PATH = "/bundles/oncology-us.json"

public struct BundleManifest: Sendable, Equatable {
    public let scope = "oncology-us"
    public let version: Int, path: String, sha256: String, bytes: Int, trials: Int, schemaVersion: String, namedQuery: String, builtAt: String
    /// TRI-11: which key signed it, and the base64 DER signature over `manifestMessage`.
    public var keyId: String? = nil
    public var signature: String? = nil
}

public func parseManifest(_ m: JSONValue) -> BundleManifest? {
    func int(_ k: String, _ lo: Int) -> Int? { m[k]?.finiteNumber.flatMap { $0.rounded() == $0 && Int($0) >= lo ? Int($0) : nil } }
    guard m["scope"]?.stringValue == "oncology-us", let v = int("version", 1), let bytes = int("bytes", 1), let trials = int("trials", 0),
          let path = m["path"]?.stringValue, path == "/bundles/oncology-us-v\(v).bundle",
          let sha = m["sha256"]?.stringValue, (try? #/^[0-9a-f]{64}$/#.wholeMatch(in: sha)) != nil,
          let schema = m["schemaVersion"]?.stringValue,
          let named = m["namedQuery"]?.stringValue, (try? #/^[a-z0-9-]{1,64}$/#.wholeMatch(in: named)) != nil,
          let built = m["builtAt"]?.stringValue, iso(built) != nil else { return nil }
    return BundleManifest(version: v, path: path, sha256: sha, bytes: bytes, trials: trials, schemaVersion: schema, namedQuery: named, builtAt: built,
                          keyId: m["keyId"]?.stringValue, signature: m["signature"]?.stringValue)
}

public enum SyncPlan: Sendable { case keep, download, rejectSchema }

public func planSync(_ installed: InstalledBundle?, _ m: BundleManifest) -> SyncPlan {
    if m.schemaVersion != EXPECTED_SCHEMA { return .rejectSchema }
    guard let i = installed else { return .download }
    return i.version == m.version && i.sha256 == m.sha256 ? .keep : .download
}

public func isStale(_ builtAt: String, nowIso: String, maxAgeDays: Int = 21) -> Bool {
    guard let b = iso(builtAt), let n = iso(nowIso) else { return true }
    return n.timeIntervalSince(b) > Double(maxAgeDays) * 86_400
}

public func installedFrom(_ m: BundleManifest) -> InstalledBundle {
    InstalledBundle(version: m.version, sha256: m.sha256, trials: m.trials, namedQuery: m.namedQuery, builtAt: m.builtAt)
}
