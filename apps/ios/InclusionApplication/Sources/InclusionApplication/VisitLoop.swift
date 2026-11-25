// Visit Loop (mirror apps/web/src/application/patient/visitLoop.ts and agendaContribution.ts):
// visits, the morning-of reminder, the ranked pre-visit agenda and the proactive Door Check.
// Pure and deterministic; checked by packages/conformance/visits on every platform.
import Foundation
import InclusionDomain
import InclusionRecords

// MARK: - Agenda contributions (the shape every feature exports)

public enum AgendaKind: String, Sendable, CaseIterable {
    case symptom, unknown, result, door
    var order: Int { switch self { case .symptom: 0; case .unknown: 1; case .result: 2; case .door: 3 } }
}

/// One agenda item. `urgency`: 3 call now, 2 time-sensitive, 1 worth asking, 0 for information.
/// `params` follow the web's convention: fact (a fact ID), date (ISO), settles (a ranking key), count.
public struct AgendaContribution: Sendable, Equatable {
    public let id: String
    public let kind: AgendaKind
    public let urgency: Int
    public let messageKey: String
    public let params: [String: JSONValue]
    public let sourceRef: String
    public init(id: String, kind: AgendaKind, urgency: Int, messageKey: String, params: [String: JSONValue], sourceRef: String) {
        self.id = id; self.kind = kind; self.urgency = urgency; self.messageKey = messageKey; self.params = params; self.sourceRef = sourceRef
    }
}

public struct AgendaContext: Sendable {
    public let state: PatientState
    public let insights: PatientInsights?
    public let today: String
}

/// The agenda's contributors: Daily Pulse (symptoms) and Results Before the Call (results flagged
/// for questions), the same as the web's agendaContributors.ts.
public typealias AgendaContributor = @Sendable (AgendaContext) -> [AgendaContribution]

public enum AgendaContributors {
    /// Contributors that need no services.
    public static let all: [AgendaContributor] = [dailyPulseAgenda]

    /// Everything the agenda hears from for this patient (Results needs its report glossary).
    @MainActor public static func standard(_ patient: PatientController) -> [AgendaContributor] {
        all + [resultsAgenda(terms: patient.reportGlossary)]
    }
}

/// Daily Pulse: the last two weeks of check-ins (red flags, amber symptoms, activity drift).
public let dailyPulseAgenda: AgendaContributor = { ctx in
    pulseAgendaItems(PulseJSON.decode(ctx.state.pulse).checkins, ctx.today).map(AgendaContribution.init(pulse:))
}

/// Results Before the Call: held, unread and question-worthy results, and the doors they moved.
public func resultsAgenda(terms: ReportGlossary) -> AgendaContributor {
    { ctx in resultsAgendaItems(ctx.state.results, now: iso("\(ctx.today)T12:00:00Z") ?? Date(), terms: terms) }
}

public func settlesOf(_ c: AgendaContribution) -> Double { c.params["settles"]?.finiteNumber ?? 0 }

/// Code-unit order, identical to the web's and Kotlin's.
private func codeUnitsLess(_ a: String, _ b: String) -> Bool { Array(a.utf16).lexicographicallyPrecedes(Array(b.utf16)) }

/// The agenda order: urgency, then trials settled, then kind, then ID.
public func rankAgenda(_ items: [AgendaContribution], max: Int = 20) -> [AgendaContribution] {
    var best: [String: AgendaContribution] = [:]
    for c in items where (0...3).contains(c.urgency) && !c.id.isEmpty {
        if let prev = best[c.id], prev.urgency >= c.urgency { continue }
        best[c.id] = c
    }
    return Array(best.values.sorted { a, b in
        if a.urgency != b.urgency { return a.urgency > b.urgency }
        if settlesOf(a) != settlesOf(b) { return settlesOf(a) > settlesOf(b) }
        if a.kind.order != b.kind.order { return a.kind.order < b.kind.order }
        return codeUnitsLess(a.id, b.id)
    }.prefix(max))
}

// MARK: - Visits

public struct Visit: Sendable, Equatable, Identifiable {
    public let id: String
    public var date: String
    public var time: String?
    public var clinician: String
    public var place: String
    public let createdAt: String
    public var notifiedAt: String?
}

public struct VisitInput: Sendable, Equatable {
    public var date: String, time: String?, clinician: String, place: String
    public init(date: String, time: String? = nil, clinician: String = "", place: String = "") {
        self.date = date; self.time = time; self.clinician = clinician; self.place = place
    }
}

public enum VisitError: String, Sendable, Error { case DATE_INVALID, TIME_INVALID, TOO_LONG }

public struct PlannedMedication: Sendable, Equatable {
    public let drug: String, therapyClass: String, status: String, quote: String
    public let startOn: String?
    public init(drug: String, therapyClass: String, status: String, quote: String, startOn: String? = nil) {
        self.drug = drug; self.therapyClass = therapyClass; self.status = status; self.quote = quote; self.startOn = startOn
    }
}

public struct AfterVisitRecord: Sendable, Equatable {
    public let id: String, at: String
    public let visitId: String?
    public let method: String
    public let facts: Int
    public let medications: [PlannedMedication]
    public let procedures: [[String]]
    public let nextVisit: String?
}

public struct DoorAlertTrial: Sendable, Equatable { public let nctId: String, title: String; public let distanceKm: Double? }

public struct DoorAlert: Sendable, Equatable {
    public let therapyClass: String, drug: String
    public let closes: [DoorAlertTrial]
    public let before: Int
    public let createdAt: String, expiresOn: String
    public var dismissedAt: String?
}

public struct VisitLoopState: Sendable, Equatable {
    public var visits: [Visit] = []
    public var afterVisits: [AfterVisitRecord] = []
    public var alerts: [DoorAlert] = []
    public init() {}
}

public let MAX_VISITS = 20
public let DOOR_ALERT_DAYS = 14
public let MORNING_HOUR = 7

private func isIsoDate(_ s: String) -> Bool { s.count == 10 && parseIsoDate(s).map(formatIsoDate) == s }

public func addIsoDays(_ date: String, _ days: Int) -> String { parseIsoDate(date).map { formatIsoDate(addDays($0, days)) } ?? date }

private func collapse(_ s: String) -> String {
    s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
}

public func validateVisit(_ input: VisitInput) -> Result<VisitInput, VisitError> {
    let date = input.date.trimmingCharacters(in: .whitespaces)
    guard isIsoDate(date) else { return .failure(.DATE_INVALID) }
    let time = (input.time ?? "").trimmingCharacters(in: .whitespaces)
    if !time.isEmpty, time.range(of: "^([01]\\d|2[0-3]):[0-5]\\d$", options: .regularExpression) == nil { return .failure(.TIME_INVALID) }
    let clinician = collapse(input.clinician), place = collapse(input.place)
    guard clinician.count <= 120, place.count <= 120 else { return .failure(.TOO_LONG) }
    return .success(VisitInput(date: date, time: time.isEmpty ? nil : time, clinician: clinician, place: place))
}

private func sortVisits(_ v: [Visit]) -> [Visit] {
    v.sorted { ($0.date, $0.time ?? "", $0.id) < ($1.date, $1.time ?? "", $1.id) }
}

public func addVisit(_ s: VisitLoopState, _ input: VisitInput, id: String, at: String) -> Result<VisitLoopState, VisitError> {
    switch validateVisit(input) {
    case .failure(let e): return .failure(e)
    case .success(let v):
        guard s.visits.count < MAX_VISITS else { return .failure(.TOO_LONG) }
        var n = s
        n.visits = sortVisits(s.visits + [Visit(id: id, date: v.date, time: v.time, clinician: v.clinician, place: v.place, createdAt: at)])
        return .success(n)
    }
}

public func editVisit(_ s: VisitLoopState, _ id: String, _ input: VisitInput) -> Result<VisitLoopState, VisitError> {
    switch validateVisit(input) {
    case .failure(let e): return .failure(e)
    case .success(let v):
        var n = s
        n.visits = sortVisits(s.visits.map { x in
            guard x.id == id else { return x }
            var y = x
            y.date = v.date; y.time = v.time; y.clinician = v.clinician; y.place = v.place
            if x.date != v.date { y.notifiedAt = nil }
            return y
        })
        return .success(n)
    }
}

public func upcomingVisits(_ s: VisitLoopState, today: String) -> [Visit] { sortVisits(s.visits.filter { $0.date >= today }) }
public func nextVisit(_ s: VisitLoopState, today: String) -> Visit? { upcomingVisits(s, today: today).first }
public func dueVisitReminders(_ s: VisitLoopState, today: String, hour: Int) -> [Visit] {
    hour < MORNING_HOUR ? [] : s.visits.filter { $0.date == today && $0.notifiedAt == nil }
}

/// Opaque and stable: nothing on the system's notification list names the visit or the clinic.
public func visitReminderId(_ v: Visit) -> String {
    var h: UInt64 = 0xcbf2_9ce4_8422_2325
    for b in "\(v.id)|\(v.date)".utf8 { h = (h ^ UInt64(b)) &* 0x100_0000_01b3 }
    return "visit-" + String(h, radix: 16)
}

// MARK: - Proactive Door Check

public struct MedicationMention: Sendable { public let text: String, status: String; public init(text: String, status: String) { self.text = text; self.status = status } }
public struct ProactiveCheck: Sendable, Equatable { public let drug: String, therapyClass: String }

/// Newly planned or started medicines with a known class, once per class, not already alerted.
public func proactiveDoorChecks(_ meds: [MedicationMention], alerted: [String], drugs: DrugTable) -> [ProactiveCheck] {
    var out: [ProactiveCheck] = []
    for m in meds where m.status == "PLANNED" || m.status == "NEW" {
        guard let d = drugs.find(m.text) else { continue }
        let cls = d.primaryClass
        if alerted.contains(cls) || out.contains(where: { $0.therapyClass == cls }) { continue }
        out.append(ProactiveCheck(drug: d.name, therapyClass: cls))
    }
    return out
}

/// The time-boxed alert: until the first dose when it is in the future, else two weeks. Nil if nothing closes.
public func doorAlert(_ s: DoorCheckSummary, drug: String, distances: [String: Double?], today: String, at: String, startOn: String? = nil) -> DoorAlert? {
    guard !s.closes.isEmpty else { return nil }
    let expires = startOn.flatMap { isIsoDate($0) && $0 > today ? $0 : nil } ?? addIsoDays(today, DOOR_ALERT_DAYS)
    return DoorAlert(therapyClass: s.therapyClass, drug: drug, closes: s.closes.map { DoorAlertTrial(nctId: $0.nctId, title: $0.title, distanceKm: distances[$0.nctId] ?? nil) },
                     before: s.before, createdAt: at, expiresOn: expires)
}

/// How far the nearest trial the alert would close is (km), for the headline ("including one 64 km
/// away"); nil when no closing trial has a known distance.
public func nearestClosingKm(_ a: DoorAlert) -> Double? { a.closes.compactMap { $0.distanceKm }.filter(\.isFinite).min() }

public func activeAlerts(_ s: VisitLoopState, today: String) -> [DoorAlert] { s.alerts.filter { $0.expiresOn >= today && $0.dismissedAt == nil } }

public func withAlerts(_ s: VisitLoopState, _ alerts: [DoorAlert]) -> VisitLoopState {
    var n = s
    n.alerts = Array((alerts + s.alerts.filter { a in !alerts.contains { $0.therapyClass == a.therapyClass } }).prefix(10))
    return n
}

// MARK: - The agenda: Visit Loop's own contributions

public let AGENDA_UNKNOWNS = 5
public let AGENDA_DOORS = 3
public let AGENDA_OPEN = 3

/// `openQuestions`: other unknown facts Needs-a-conversation trials rely on (fact, openIn).
public func visitContributions(impacts: [FactImpact], calendar: [CalendarEntry], nearMisses: [NearMiss], alerts: [DoorAlert], today: String, openQuestions: [(String, Int)] = []) -> [AgendaContribution] {
    var out: [AgendaContribution] = []
    for a in alerts where a.expiresOn >= today && a.dismissedAt == nil {
        out.append(AgendaContribution(id: "door:alert:\(a.therapyClass)", kind: .door, urgency: 2, messageKey: "visitLoop.agenda.doorAlert",
                                      params: ["drug": .string(a.drug), "count": .number(Double(a.closes.count))], sourceRef: "doorCheck/\(a.therapyClass)"))
    }
    for i in impacts.prefix(AGENDA_UNKNOWNS) {
        out.append(AgendaContribution(id: "unknown:\(i.fact)", kind: .unknown, urgency: 1, messageKey: "visitLoop.agenda.unknown",
                                      params: ["fact": .string(i.fact), "settles": .number(Double(i.settles))], sourceRef: "oneFactAway/\(i.fact)"))
    }
    let asked = Set(impacts.prefix(AGENDA_UNKNOWNS).map(\.fact))
    for (fact, openIn) in openQuestions.filter({ !asked.contains($0.0) }).prefix(AGENDA_OPEN) {
        out.append(AgendaContribution(id: "unknown:\(fact)", kind: .unknown, urgency: 1, messageKey: "visitLoop.agenda.openIn",
                                      params: ["fact": .string(fact), "count": .number(Double(openIn))], sourceRef: "openQuestion/\(fact)"))
    }
    var dated = Set<String>()
    for c in calendar.prefix(AGENDA_DOORS) {
        dated.insert(c.nctId)
        out.append(AgendaContribution(id: "door:calendar:\(c.nctId)", kind: .door, urgency: 0, messageKey: "visitLoop.agenda.calendar",
                                      params: ["nctId": .string(c.nctId), "date": .string(c.date)], sourceRef: "calendar/\(c.nctId)"))
    }
    for n in nearMisses.filter({ !dated.contains($0.nctId) }).prefix(AGENDA_DOORS) {
        out.append(AgendaContribution(id: "door:near:\(n.nctId)", kind: .door, urgency: 0,
                                      messageKey: n.reason == .rescreened ? "visitLoop.agenda.nearRetest" : "visitLoop.agenda.nearTime",
                                      params: ["nctId": .string(n.nctId), "fact": .string(n.facts.first ?? "")], sourceRef: "nearMiss/\(n.nctId)/\(n.criterion)"))
    }
    return out
}

public func buildAgenda(impacts: [FactImpact], calendar: [CalendarEntry], nearMisses: [NearMiss], alerts: [DoorAlert], today: String, extra: [AgendaContribution] = [], openQuestions: [(String, Int)] = []) -> [AgendaContribution] {
    rankAgenda(visitContributions(impacts: impacts, calendar: calendar, nearMisses: nearMisses, alerts: alerts, today: today, openQuestions: openQuestions) + extra)
}

public struct RescreenSummary: Sendable, Equatable { public let rescreened: Int, nowPossible: Int }

public func rescreenSummary(before: [String: MatchGroup], after: ScreeningResults, rescreened: Int) -> RescreenSummary {
    RescreenSummary(rescreened: rescreened, nowPossible: after.trials.filter { $0.group == .possibleMatch && before[$0.nctId] != .possibleMatch }.count)
}

// MARK: - JSON: the web's shape (PatientState.visitLoop) and the brief's agenda

public enum VisitLoopJSON {
    private static func s(_ v: String?) -> JSONValue { v.map(JSONValue.string) ?? .null }

    public static func encode(_ st: VisitLoopState) -> JSONValue {
        .object([
            "v": 1,
            "visits": .array(st.visits.map { v in
                var o: [String: JSONValue] = ["id": .string(v.id), "date": .string(v.date), "clinician": .string(v.clinician), "place": .string(v.place), "createdAt": .string(v.createdAt)]
                if let t = v.time { o["time"] = .string(t) }
                if let n = v.notifiedAt { o["notifiedAt"] = .string(n) }
                return .object(o)
            }),
            "afterVisits": .array(st.afterVisits.map { r in
                var o: [String: JSONValue] = ["id": .string(r.id), "at": .string(r.at), "method": .string(r.method), "facts": .number(Double(r.facts)),
                    "medications": .array(r.medications.map { m in
                        var mo: [String: JSONValue] = ["drug": .string(m.drug), "therapyClass": .string(m.therapyClass), "status": .string(m.status), "quote": .string(m.quote)]
                        if let d = m.startOn { mo["startOn"] = .string(d) }
                        return .object(mo)
                    }),
                    "procedures": .array(r.procedures.map { .object(["kind": .string($0.first ?? "OTHER"), "quote": .string($0.last ?? "")]) })]
                if let v = r.visitId { o["visitId"] = .string(v) }
                if let n = r.nextVisit { o["nextVisit"] = .string(n) }
                return .object(o)
            }),
            "alerts": .array(st.alerts.map { a in
                var o: [String: JSONValue] = ["therapyClass": .string(a.therapyClass), "drug": .string(a.drug), "before": .number(Double(a.before)),
                    "createdAt": .string(a.createdAt), "expiresOn": .string(a.expiresOn),
                    "closes": .array(a.closes.map { .object(["nctId": .string($0.nctId), "title": .string($0.title), "distanceKm": $0.distanceKm.map(JSONValue.number) ?? .null]) })]
                if let d = a.dismissedAt { o["dismissedAt"] = .string(d) }
                return .object(o)
            }),
        ])
    }

    public static func decode(_ raw: JSONValue?) -> VisitLoopState {
        guard let o = raw, o["v"]?.finiteNumber == 1 else { return VisitLoopState() }
        var st = VisitLoopState()
        st.visits = (o["visits"]?.arrayValue ?? []).compactMap { v in
            guard let id = v["id"]?.stringValue, let date = v["date"]?.stringValue else { return nil }
            return Visit(id: id, date: date, time: v["time"]?.stringValue, clinician: v["clinician"]?.stringValue ?? "", place: v["place"]?.stringValue ?? "",
                         createdAt: v["createdAt"]?.stringValue ?? "", notifiedAt: v["notifiedAt"]?.stringValue)
        }
        st.afterVisits = (o["afterVisits"]?.arrayValue ?? []).compactMap { r in
            guard let id = r["id"]?.stringValue else { return nil }
            return AfterVisitRecord(id: id, at: r["at"]?.stringValue ?? "", visitId: r["visitId"]?.stringValue, method: r["method"]?.stringValue ?? "TEXT",
                                    facts: Int(r["facts"]?.finiteNumber ?? 0),
                                    medications: (r["medications"]?.arrayValue ?? []).compactMap { m in
                                        m["drug"]?.stringValue.map { PlannedMedication(drug: $0, therapyClass: m["therapyClass"]?.stringValue ?? "", status: m["status"]?.stringValue ?? "PLANNED", quote: m["quote"]?.stringValue ?? "", startOn: m["startOn"]?.stringValue) }
                                    },
                                    procedures: (r["procedures"]?.arrayValue ?? []).map { [$0["kind"]?.stringValue ?? "OTHER", $0["quote"]?.stringValue ?? ""] },
                                    nextVisit: r["nextVisit"]?.stringValue)
        }
        st.alerts = (o["alerts"]?.arrayValue ?? []).compactMap { a in
            guard let cls = a["therapyClass"]?.stringValue else { return nil }
            return DoorAlert(therapyClass: cls, drug: a["drug"]?.stringValue ?? "",
                             closes: (a["closes"]?.arrayValue ?? []).map { DoorAlertTrial(nctId: $0["nctId"]?.stringValue ?? "", title: $0["title"]?.stringValue ?? "", distanceKm: $0["distanceKm"]?.finiteNumber) },
                             before: Int(a["before"]?.finiteNumber ?? 0), createdAt: a["createdAt"]?.stringValue ?? "", expiresOn: a["expiresOn"]?.stringValue ?? "",
                             dismissedAt: a["dismissedAt"]?.stringValue)
        }
        return st
    }

    public static func contribution(_ c: AgendaContribution, withSource: Bool = true) -> JSONValue {
        var o: [String: JSONValue] = ["id": .string(c.id), "kind": .string(c.kind.rawValue), "urgency": .number(Double(c.urgency)),
                                      "messageKey": .string(c.messageKey), "params": .object(c.params)]
        if withSource { o["sourceRef"] = .string(c.sourceRef) }
        return .object(o)
    }

    public static func contribution(of o: JSONValue) -> AgendaContribution? {
        guard let kind = o["kind"]?.stringValue.flatMap(AgendaKind.init(rawValue:)), let u = o["urgency"]?.finiteNumber, (0...3).contains(Int(u)), Double(Int(u)) == u,
              let key = o["messageKey"]?.stringValue, key.range(of: "^[A-Za-z][A-Za-z0-9_.]{0,80}$", options: .regularExpression) != nil,
              let id = o["id"]?.stringValue else { return nil }
        let params = (o["params"]?.objectValue ?? [:]).filter { if case .null = $0.value { return false }; return true }
        return AgendaContribution(id: id, kind: kind, urgency: Int(u), messageKey: key, params: params, sourceRef: o["sourceRef"]?.stringValue ?? "")
    }
}
