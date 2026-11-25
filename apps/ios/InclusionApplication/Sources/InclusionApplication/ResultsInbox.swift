// Results Before the Call (RBC): the inbox use cases, a port of apps/web/src/application/results
// (state, inbox, questions, announce, agenda). New resources from any source (HealthKit, a FHIR file,
// the demo feed) go through one path: LOINC mapping, diff against the vault, the narrative reading
// on the device, a delivery. Nothing joins the patient's facts until they say so.
import Foundation
import InclusionDomain
import InclusionRecords

/// Calm mode (opt-in): hold new results until the care team has called, or show them explained.
public enum CalmMode: String, Sendable, Codable { case AFTER_CALL, EXPLAIN }
public enum DeliverySource: String, Sendable, Codable { case PORTAL, DEMO, FILE, PHOTO, HEALTH }
public enum DeliveryStatus: String, Sendable, Codable { case NEW, HELD, SEEN, ADDED }

public struct ReadReport: Sendable, Equatable, Codable {
    public var report: NarrativeReport
    public var reading: NarrativeReading
}

public struct Delivery: Sendable, Equatable, Codable {
    public var id: String
    public var at: String
    public var source: DeliverySource
    public var label: String
    public var labs: [LabValue]
    public var reports: [ReadReport]
    public var backfill: Int
    /// Fact candidates from the new values, kept in the web's JSON shape.
    public var candidatesJSON: [JSONValue]
    public var status: DeliveryStatus
    public var doors: ResultDoorChanges?
    public var addedAt: String?
    public var dropped: Int?

    public var candidates: [Candidate] { candidatesJSON.compactMap(RecordsJSON.candidateOf) }
}

public struct ResultsVault: Sendable, Equatable, Codable {
    public var v = 1
    public var calm: CalmMode?
    public var labs: [LabValue] = []
    public var reports: [ReportStub] = []
    public var deliveries: [Delivery] = []
    public var demoCursor: Int?
    /// HealthKit's anchored-query anchor (opaque, sealed in the vault with everything else).
    public var healthAnchor: String?
    /// The portal's token state (SMART on FHIR refresh token, never an access token), sealed in the
    /// vault with everything else; the same JSON as Android and the web (`portal`).
    public var portal: JSONValue?
    public var remindAt: String?
    public var remindedAt: String?
    /// When the patient last opened the Doors section (its tab shows door news added after this).
    public var doorsSeenAt: String?
    public init() {}
}

public let MAX_DELIVERIES = 20
public let MAX_RESULTS_HISTORY = 600
public let HOLD_REMINDER_DAYS = 2

public enum ResultsJSON {
    public static func encode(_ r: ResultsVault) -> JSONValue? {
        (try? JSONEncoder().encode(r)).flatMap { try? JSONDecoder().decode(JSONValue.self, from: $0) }
    }
    public static func decode(_ j: JSONValue?) -> ResultsVault? {
        guard let j, j["v"]?.finiteNumber == 1, let data = try? JSONEncoder().encode(j) else { return nil }
        return try? JSONDecoder().decode(ResultsVault.self, from: data)
    }
}

private func isoAdd(_ iso: String, days: Int) -> String {
    let d = InclusionApplication.iso(iso) ?? Date()
    return ISO8601DateFormatter().string(from: d.addingTimeInterval(Double(days) * 86_400))
}

public func unread(_ r: ResultsVault) -> [Delivery] { r.deliveries.filter { $0.status == .NEW || $0.status == .HELD } }

public func reminderDue(_ r: ResultsVault, nowIso: String) -> Bool {
    guard let at = r.remindAt.flatMap(iso), r.remindedAt == nil, let now = iso(nowIso) else { return false }
    return now >= at && r.deliveries.contains { $0.status == .HELD }
}

/// The care team has called: held results are shown, the reminder is cleared.
public func release(_ r: ResultsVault) -> ResultsVault {
    var out = r
    out.remindAt = nil
    out.remindedAt = nil
    out.deliveries = r.deliveries.map { d in var x = d; if x.status == .HELD { x.status = .NEW }; return x }
    return out
}

public func setCalm(_ r: ResultsVault, _ calm: CalmMode) -> ResultsVault {
    var out = calm == .EXPLAIN ? release(r) : r
    out.calm = calm
    return out
}

public func snooze(_ r: ResultsVault, nowIso: String) -> ResultsVault {
    var out = r
    out.remindedAt = nil
    out.remindAt = isoAdd(nowIso, days: HOLD_REMINDER_DAYS)
    return out
}

/// The system reminder's id for held results (the notification says nothing about them).
public let HOLD_REMINDER_ID = "results-hold"

/**
 When the quiet system reminder for held results should fire (mirror Android holdReminderAt): only
 while calm mode holds something and the person has not been reminded yet. nil: none scheduled.
 */
public func holdReminderAt(_ r: ResultsVault) -> Date? {
    guard r.calm == .AFTER_CALL, r.remindedAt == nil, r.deliveries.contains(where: { $0.status == .HELD }) else { return nil }
    return r.remindAt.flatMap(iso)
}

private func instant(_ s: String?) -> Date { s.flatMap(iso) ?? .distantPast }

/**
 Door news for the Doors tab (mirror web doorNews): the trials whose doors moved (opened, closed,
 shifted, or a rule that now passes or no longer passes) with results added since the Doors section
 was last opened. Sorted, without repeats; timestamps compared as instants.
 */
public func doorNews(_ r: ResultsVault) -> [String] {
    let seen = instant(r.doorsSeenAt)
    var ids = Set<String>()
    for d in r.deliveries {
        guard d.status == .ADDED, let doors = d.doors, instant(d.addedAt) > seen else { continue }
        for x in doors.opened + doors.closed + doors.shifted { ids.insert(x.nctId) }
        for g in doors.rules { ids.formUnion(g.nowPass + g.nowFail) }
    }
    return ids.sorted()
}

/// The Doors section was opened; never earlier than the newest addition (another device's clock).
public func markDoorsSeen(_ r: ResultsVault, at: String) -> ResultsVault {
    var seen = at
    for d in r.deliveries where d.status == .ADDED {
        if let a = d.addedAt, instant(a) > instant(seen) { seen = a }
    }
    var out = r
    out.doorsSeenAt = seen
    return out
}

/// The patient left the inbox: every delivery shown as new is now opened.
public func markAllSeen(_ r: ResultsVault) -> ResultsVault {
    var out = r
    out.deliveries = r.deliveries.map { d in var x = d; if x.status == .NEW { x.status = .SEEN }; return x }
    return out
}

/**
 The questions' heading (mirror web questionsHeading): "Questions for Dr. Patel" when the next visit
 names who it is with, otherwise "Questions for your care team". Keys use the web's dots.
 */
public func questionsHeading(_ next: Visit?) -> ResultQuestion {
    let name = (next?.clinician ?? "").split(whereSeparator: \.isWhitespace).joined(separator: " ")
    guard !name.isEmpty else { return ResultQuestion(id: "heading", key: "inbox.questions.title", params: [:]) }
    let clipped = name.count > 60 ? String(name.prefix(59)).trimmingCharacters(in: .whitespaces) + "…" : name
    return ResultQuestion(id: "heading", key: "inbox.questions.titleFor", params: ["name": clipped])
}

// MARK: - Ingest

private let ratioFacts: Set<String> = ["bilirubin_x_uln", "ast_x_uln", "alt_x_uln"]

/// What the vault holds, for the diff: the results history plus every source the facts name.
public func heldOf(_ r: ResultsVault, _ facts: FactStore) -> HeldResults {
    var refs: [String] = []
    for f in facts.values { for c in [f.candidate] + f.conflicts { if let ref = c.source.ref { refs.append(ref) } } }
    return HeldResults(labs: r.labs, reports: r.reports, refs: refs)
}

/// The first history: the facts' lab values and, for a sample patient, its synthetic records.
public func seedResults(_ facts: FactStore, sample: SamplePatient?) -> ResultsVault {
    var out = ResultsVault()
    if let sample, let resources = try? resourcesOf(sample.bundle) {
        let r = resultsOf(resources)
        out.labs = r.labs
        out.reports = r.reports.map(\.stub)
    }
    for f in facts.values.sorted(by: { $0.id < $1.id }) {
        guard let test = testForFact(f.id), !ratioFacts.contains(f.id), let value = f.value.finiteNumber,
              let date = f.candidate.observedAt ?? f.source.date else { continue }
        if out.labs.contains(where: { $0.code == test.id && $0.date == date }) { continue }
        out.labs.append(LabValue(code: test.id, value: value, unit: "", date: date, ref: f.source.ref))
    }
    return out
}

public enum IngestOutcome: Sendable, Equatable {
    case new(Delivery, ResultsVault)
    case nothingNew(ResultsVault, backfill: Int)

    public var results: ResultsVault {
        switch self { case .new(_, let r), .nothingNew(let r, _): return r }
    }
}

/// One delivery's worth of new results, diffed against the vault. `readWithModel` is the on-device
/// model's reply for a report with no section headers (ONLY_ON_DEVICE), or nil without one.
public func ingest(
    _ results: ResultsVault, facts: FactStore, resources: [JSONValue], source: DeliverySource, label: String, id: String,
    nowIso: String, today: String, drugs: DrugTable, dropped: Int? = nil,
    readWithModel: (@Sendable (String) async -> String?)? = nil
) async -> IngestOutcome {
    let incoming = resultsOf(resources)
    let diff = diffResults(heldOf(results, facts), labs: incoming.labs, reports: incoming.reports)
    var history = results
    history.labs = Array((results.labs + diff.newLabs + diff.backfillLabs).suffix(MAX_RESULTS_HISTORY))
    history.reports = Array((results.reports + (diff.newReports + diff.backfillReports).map(\.stub)).suffix(MAX_RESULTS_HISTORY))
    let backfill = diff.backfillLabs.count + diff.backfillReports.count
    if diff.newLabs.isEmpty && diff.newReports.isEmpty { return .nothingNew(history, backfill: backfill) }
    var reports: [ReadReport] = []
    for r in diff.newReports {
        var reading = readNarrativeRules(r.text)
        if reading.method == .none, let readWithModel {
            reading = (await readWithModel(r.text)).map { validateNarrative($0, r.text) } ?? .empty
        }
        reports.append(ReadReport(report: r, reading: reading))
    }
    let refs = Set((diff.newLabs.compactMap(\.ref)) + diff.newReports.compactMap(\.ref))
    let candidates = mapFhir(resources, now: today, drugs: drugs).candidates.filter { $0.source.ref.map(refs.contains) ?? false }
    let held = results.calm == .AFTER_CALL
    let delivery = Delivery(
        id: id, at: nowIso, source: source, label: label, labs: diff.newLabs, reports: reports, backfill: backfill,
        candidatesJSON: candidates.map(RecordsJSON.candidate), status: held ? .HELD : .NEW, doors: nil, addedAt: nil,
        dropped: (dropped ?? 0) > 0 ? dropped : nil)
    if held && history.remindAt == nil { history.remindAt = isoAdd(nowIso, days: HOLD_REMINDER_DAYS) }
    history.deliveries = Array(([delivery] + history.deliveries).prefix(MAX_DELIVERIES))
    return .new(delivery, history)
}

/**
 Merges an ingest outcome, computed from `snapshot`, into the `latest` results (which may have
 changed while the delivery was read): only what the outcome added is appended, nothing the latest
 state holds is overwritten (the web's mergeOutcome).
 */
public func mergeOutcome(latest: ResultsVault, snapshot: ResultsVault, outcome: IngestOutcome) -> ResultsVault {
    let r = outcome.results
    let labKeys = Set(latest.labs.map(labKey))
    let repKeys = Set(latest.reports.map { reportKey(kind: $0.kind, date: $0.date, title: $0.title) })
    let labs = r.labs.dropFirst(min(snapshot.labs.count, r.labs.count)).filter { !labKeys.contains(labKey($0)) }
    let reports = r.reports.dropFirst(min(snapshot.reports.count, r.reports.count))
        .filter { !repKeys.contains(reportKey(kind: $0.kind, date: $0.date, title: $0.title)) }
    var out = latest
    out.labs = Array((latest.labs + labs).suffix(MAX_RESULTS_HISTORY))
    out.reports = Array((latest.reports + reports).suffix(MAX_RESULTS_HISTORY))
    if case .new(let d, _) = outcome, !latest.deliveries.contains(where: { $0.id == d.id }) {
        out.deliveries = Array(([d] + latest.deliveries).prefix(MAX_DELIVERIES))
        if d.status == .HELD { out.remindAt = latest.remindAt ?? r.remindAt }
    }
    if r.healthAnchor != snapshot.healthAnchor { out.healthAnchor = r.healthAnchor }
    return out
}

/// The facts after the patient adds a delivery's values: the newest lab becomes the confirmed fact.
public func factsWith(_ facts: FactStore, _ candidates: [Candidate], at: String) -> FactStore {
    var labs: [String: Candidate] = [:]
    var others: [Candidate] = []
    for c in candidates {
        if testForFact(c.id) == nil { others.append(c) } else if (labs[c.id]?.observedAt ?? "") <= (c.observedAt ?? "") { labs[c.id] = c }
    }
    var next = forge(facts, others, at: at)
    for id in Set(others.map(\.id)) { next = confirmFact(next, id, at: at) }
    for (id, c) in labs {
        if let current = next[id], (current.candidate.observedAt ?? "") > (c.observedAt ?? "") { continue }
        next[id] = ForgedFact(candidate: c, status: .CONFIRMED, updatedAt: at)
    }
    return next
}

/// Door changes for adding these values (the engine before and after). Nil without trials.
public func doorsFor(_ input: ScreenInput, _ facts: FactStore, _ candidates: [Candidate], at: String) -> ResultDoorChanges? {
    guard !input.trials.isEmpty, !candidates.isEmpty else { return nil }
    let next = engineFacts(factsWith(facts, candidates, at: at))
    var orderedIds: [String] = []
    for c in candidates where !orderedIds.contains(c.id) { orderedIds.append(c.id) }
    return try? resultDoorChanges(input, next: next, changed: orderedIds)
}

// MARK: - Questions (fixed neutral templates)

public struct ResultQuestion: Sendable, Equatable {
    public let id: String
    /// Web catalog key with dots ("inbox.q.term").
    public let key: String
    public let params: [String: String]
}

private func clip(_ s: String) -> String {
    let ns = s as NSString
    guard ns.length > 140 else { return s }
    return (ns.substring(to: 139) as String).trimmingCharacters(in: .whitespaces) + "…"
}

private func abbr(_ code: String) -> String { publicTest(code)?.abbr ?? code }

func jsNum(_ x: Double) -> String { x == x.rounded() && abs(x) < 1e15 ? String(Int64(x)) : "\(x)" }

public func reportQuestions(_ r: ReadReport, terms: ReportGlossary) -> [ResultQuestion] {
    let ref = r.report.ref ?? "\(r.report.code):\(r.report.date)"
    var out: [ResultQuestion] = []
    if let change = r.reading.changes.first {
        out.append(ResultQuestion(id: "change:\(ref)", key: "inbox.q.whatChanged", params: ["quote": clip(change)]))
    }
    if !r.reading.comparison.isEmpty || !r.reading.changes.isEmpty {
        out.append(ResultQuestion(id: "compare:\(ref)", key: "inbox.q.compareLast", params: [:]))
    }
    var words: [String] = []
    for s in r.reading.impression + r.reading.changes {
        for seg in terms.segments(s) {
            if case .report(let id)? = seg.term, id != "impression", id != "comparison" {
                let w = seg.text.lowercased()
                if !words.contains(w) { words.append(w) }
            }
        }
    }
    for w in words.prefix(2) { out.append(ResultQuestion(id: "term:\(ref):\(w)", key: "inbox.q.term", params: ["term": w])) }
    out.append(ResultQuestion(id: "next:\(ref)", key: "inbox.q.nextSteps", params: [:]))
    out.append(ResultQuestion(id: "trials:\(ref)", key: "inbox.q.trials", params: [:]))
    return out
}

public func labQuestions(_ labs: [LabValue], history: [LabValue], doors: ResultDoorChanges?) -> [ResultQuestion] {
    var out: [ResultQuestion] = []
    var seen = Set<String>()
    for l in labs where seen.insert(l.code).inserted {
        let flag = flagOf(l)
        if flag == .low || flag == .high {
            out.append(ResultQuestion(id: "outside:\(l.code):\(l.date)", key: "inbox.q.labOutside", params: ["test": abbr(l.code)]))
        }
        if let c = trendOf(history.filter { $0.date <= l.date }, l.code).change, c.kind != .first, c.kind != .same, let from = c.from {
            out.append(ResultQuestion(
                id: "trend:\(l.code):\(l.date)", key: "inbox.q.labChange",
                params: ["test": abbr(l.code), "from": jsNum(from), "to": jsNum(c.to)]))
        }
    }
    if let doors, !doors.rules.isEmpty {
        out.append(ResultQuestion(id: "doors:\(labs.first?.date ?? "")", key: "inbox.q.labTrials", params: [:]))
    }
    return out
}

public func deliveryQuestions(_ d: Delivery, history: [LabValue], terms: ReportGlossary) -> [ResultQuestion] {
    let all = labQuestions(d.labs, history: history, doors: d.doors) + d.reports.flatMap { reportQuestions($0, terms: terms) }
    var seen = Set<String>()
    return all.filter { seen.insert($0.id).inserted }
}

// MARK: - Door announcements

public struct DoorAnnouncement: Sendable, Equatable {
    public let category: TestCategory
    public let lab: LabValue
    /// "is back to" (it came back into the lab's range) or "is … now".
    public let back: Bool
    public let nowPass: [String]
    public let nowFail: [String]
}

public func doorAnnouncements(_ d: Delivery, history: [LabValue]) -> [DoorAnnouncement] {
    guard let doors = d.doors else { return [] }
    let order = Dictionary(uniqueKeysWithValues: publicTests.enumerated().map { ($0.element.id, $0.offset) })
    return doors.rules.compactMap { r in
        let lab = d.labs.filter { publicTest($0.code)?.category == r.category && publicTest($0.code)?.fact != nil }
            .enumerated().sorted { (order[$0.element.code] ?? 0, $0.offset) < (order[$1.element.code] ?? 0, $1.offset) }.first?.element
        guard let lab else { return nil }
        let change = trendOf(history.filter { $0.date <= lab.date }, lab.code).change
        return DoorAnnouncement(category: r.category, lab: lab, back: change?.range == .backInRange, nowPass: r.nowPass, nowFail: r.nowFail)
    }
}

// MARK: - Agenda export

public let AGENDA_WINDOW_DAYS = 60

private let agendaUrgency: [String: Int] = [
    "inbox.q.labOutside": 2, "inbox.q.whatChanged": 2, "inbox.q.labChange": 1, "inbox.q.labTrials": 1,
    "inbox.q.compareLast": 1, "inbox.q.term": 0, "inbox.q.nextSteps": 1, "inbox.q.trials": 1,
]

/// What the new results add to the next visit's agenda (Visit Loop), most urgent first.
public func resultsAgendaItems(_ results: ResultsVault?, now: Date, terms: ReportGlossary) -> [AgendaContribution] {
    guard let results else { return [] }
    let since = now.addingTimeInterval(-Double(AGENDA_WINDOW_DAYS) * 86_400)
    let recent = results.deliveries.filter { (iso($0.at).map { $0 >= since }) ?? false }
    var out: [AgendaContribution] = []
    let held = recent.filter { $0.status == .HELD }
    if !held.isEmpty {
        out.append(AgendaContribution(
            id: "results:held", kind: .result, urgency: 1, messageKey: "inbox.agenda.held", params: agendaParams(["count": String(held.count)]),
            sourceRef: held.map(\.id).joined(separator: ",")))
    }
    // Newest first: each lab test is asked about once, from the newest delivery that has it (as on the web).
    let shown = recent.filter { $0.status != .HELD }
        .sorted { (iso($0.at) ?? .distantPast) > (iso($1.at) ?? .distantPast) }
    var labsCovered = Set<String>()
    var labTrialsAsked = false
    var doorsShown = false
    for d in shown {
        for q in deliveryQuestions(d, history: results.labs, terms: terms) {
            let parts = q.id.split(separator: ":", omittingEmptySubsequences: false).map(String.init)
            if (parts[0] == "outside" || parts[0] == "trend"), parts.count > 1, labsCovered.contains(parts[1]) { continue }
            if q.key == "inbox.q.labTrials" { if labTrialsAsked { continue }; labTrialsAsked = true }
            out.append(AgendaContribution(
                id: "results:\(q.id)", kind: q.key == "inbox.q.labTrials" ? .door : .result, urgency: agendaUrgency[q.key] ?? 1,
                messageKey: q.key, params: agendaParams(q.params), sourceRef: d.id))
        }
        for l in d.labs { labsCovered.insert(l.code) }
        for r in d.reports where r.reading.method == .none {
            out.append(AgendaContribution(
                id: "results:unread:\(r.report.ref ?? "\(r.report.code):\(r.report.date)")", kind: .unknown, urgency: 1,
                messageKey: "inbox.agenda.unread", params: agendaParams(["date": r.report.date]), sourceRef: d.id))
        }
        // Doors: only the newest delivery that moved any.
        guard let doors = d.doors, !doorsShown, !(doors.closed.isEmpty && doors.opened.isEmpty) else { continue }
        doorsShown = true
        if !doors.closed.isEmpty {
            out.append(AgendaContribution(
                id: "results:closed:\(d.id)", kind: .door, urgency: 2, messageKey: "inbox.agenda.doorsClosed",
                params: agendaParams(["count": String(doors.closed.count)]), sourceRef: doors.closed.map(\.nctId).joined(separator: ",")))
        }
        if !doors.opened.isEmpty {
            out.append(AgendaContribution(
                id: "results:opened:\(d.id)", kind: .door, urgency: 1, messageKey: "inbox.agenda.doorsOpened",
                params: agendaParams(["count": String(doors.opened.count)]), sourceRef: doors.opened.map(\.nctId).joined(separator: ",")))
        }
    }
    var seen = Set<String>()
    let unique = out.filter { seen.insert($0.id).inserted }
    return unique.enumerated().sorted { a, b in
        if a.element.urgency != b.element.urgency { return a.element.urgency > b.element.urgency }
        let c = compareText(a.element.id, b.element.id)
        return c != 0 ? c < 0 : a.offset < b.offset
    }.map(\.element)
}

/// The shared agenda params: a count as a number, everything else as text (web convention).
func agendaParams(_ p: [String: String]) -> [String: JSONValue] {
    p.reduce(into: [:]) { o, kv in o[kv.key] = kv.key == "count" ? (Double(kv.value).map(JSONValue.number) ?? .string(kv.value)) : .string(kv.value) }
}
