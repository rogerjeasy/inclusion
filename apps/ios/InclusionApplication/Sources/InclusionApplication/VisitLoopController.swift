// Visit Loop's use cases (mirror apps/web/src/application/patient/VisitLoopProvider.tsx): the ranked
// agenda, visits with a morning-of local reminder, the After-Visit Summary read ON THE DEVICE ONLY
// (text, or a photo read by on-device text recognition), the item-by-item confirmation, the re-screening summary and the
// proactive Door Check. No decision is a model's.
import Foundation
import InclusionDomain
import InclusionRecords

public enum SummaryError: String, Sendable, Error { case DEMO_ONLY, DISABLED, EMPTY, MODEL_UNAVAILABLE, NOTHING_FOUND }

public struct SummaryReading: Sendable, Equatable {
    public let reading: AvsReading
    public let method: String
    public let visitId: String?
    public let fromModel: Int
}

public struct SummaryChoice: Sendable {
    public let answers: [Candidate]
    public let medications: [PlannedMedication]
    public let procedures: [[String]]
    public let nextVisit: String?
    public init(answers: [Candidate], medications: [PlannedMedication], procedures: [[String]], nextVisit: String?) {
        self.answers = answers; self.medications = medications; self.procedures = procedures; self.nextVisit = nextVisit
    }
}

public struct SaveOutcome: Sendable, Equatable {
    public let rescreened: Int, nowPossible: Int, facts: Int, medications: Int
    public let alerts: [DoorAlert]
}

@MainActor
public final class VisitLoopController {
    private let patient: PatientController
    private let contributors: [AgendaContributor]
    private let hour: () -> Int
    private var services: PatientServices { patient.sharedServices }

    public init(patient: PatientController, contributors: [AgendaContributor]? = nil,
                hour: @escaping () -> Int = { Calendar.current.component(.hour, from: Date()) }) {
        self.patient = patient; self.contributors = contributors ?? AgendaContributors.standard(patient); self.hour = hour
    }

    private var today: String { patient.today }
    private func nowIso() -> String { services.clock.nowIso() }
    private func newId() -> String { "v" + (0..<10).map { _ in String(min(35, Int(services.random() * 36)), radix: 36) }.joined() }

    public var loop: VisitLoopState { patient.state.visitLoop }
    public var upcoming: [Visit] { upcomingVisits(loop, today: today) }
    public var next: Visit? { nextVisit(loop, today: today) }
    public var alerts: [DoorAlert] { activeAlerts(loop, today: today) }

    /// The ranked agenda: Visit Loop's own items plus every registered contributor's.
    public var agenda: [AgendaContribution] {
        let i = patient.insights
        let ctx = AgendaContext(state: patient.state, insights: i, today: today)
        return buildAgenda(impacts: i?.impacts ?? [], calendar: i?.calendar ?? [], nearMisses: i?.nearMisses ?? [], alerts: loop.alerts, today: today,
                           extra: contributors.flatMap { $0(ctx) }, openQuestions: openQuestions)
    }

    private var openQuestions: [(String, Int)] {
        guard let i = patient.insights else { return [] }
        let known = Set(patient.state.facts.values.filter { $0.status == .CONFIRMED }.map(\.id))
        return careTeamQuestions(i.results, i.impacts, known: known, max: 20).compactMap { q in q.settles == 0 ? q.openIn.map { (q.fact, $0) } : nil }
    }

    /// Facts the agenda asks about: One Fact Away first, then the brief's other open questions.
    public var openFacts: [String] {
        guard let i = patient.insights else { return [] }
        let known = Set(patient.state.facts.values.filter { $0.status == .CONFIRMED }.map(\.id))
        return careTeamQuestions(i.results, i.impacts, known: known, max: 20).map(\.fact)
    }

    // MARK: Visits and the morning-of reminder

    private func schedule(_ v: Visit) async {
        guard let n = services.notifications, v.date >= today else { return }
        let auth = await n.requestAuthorization(provisional: true)
        guard auth == .allowed || auth == .provisional else { return }
        _ = await n.schedule(LocalReminder(id: visitReminderId(v), date: v.date, hour: MORNING_HOUR + 1, body: services.copy.reminder))
    }

    private func unschedule(_ v: Visit) async { await services.notifications?.cancel([visitReminderId(v)]) }

    @discardableResult
    public func addVisit(_ input: VisitInput) async -> VisitError? {
        let id = newId(), at = nowIso()
        switch InclusionApplication.addVisit(loop, input, id: id, at: at) {
        case .failure(let e): return e
        case .success(let n):
            patient.updateVisitLoop { $0 = n }
            if let v = n.visits.first(where: { $0.id == id }) { await schedule(v) }
            return nil
        }
    }

    @discardableResult
    public func editVisit(_ id: String, _ input: VisitInput) async -> VisitError? {
        let old = loop.visits.first { $0.id == id }
        switch InclusionApplication.editVisit(loop, id, input) {
        case .failure(let e): return e
        case .success(let n):
            if let old { await unschedule(old) }
            patient.updateVisitLoop { $0 = n }
            if let v = n.visits.first(where: { $0.id == id }) { await schedule(v) }
            return nil
        }
    }

    public func deleteVisit(_ id: String) async {
        if let v = loop.visits.first(where: { $0.id == id }) { await unschedule(v) }
        patient.updateVisitLoop { $0.visits.removeAll { $0.id == id } }
    }

    /// Demo: a synthetic visit today, so the whole loop can be played.
    public func addSampleVisit() async {
        guard patient.isDemo else { return }
        await addVisit(VisitInput(date: today, time: SampleAfterVisits.visitTime, clinician: SampleAfterVisits.visitClinician, place: SampleAfterVisits.visitPlace))
    }

    /// Visits whose morning has come and that were not announced yet; marks them (in-app banner).
    @discardableResult
    public func takeDueReminders() -> [Visit] {
        let due = dueVisitReminders(loop, today: today, hour: hour())
        if !due.isEmpty {
            let ids = Set(due.map(\.id)), at = nowIso()
            patient.updateVisitLoop { s in s.visits = s.visits.map { var v = $0; if ids.contains(v.id) && v.notifiedAt == nil { v.notifiedAt = at }; return v } }
        }
        return due
    }

    // MARK: After the visit

    /// The demo patient's synthetic summary, if this is a demo with one.
    public var sample: String? { patient.isDemo ? patient.state.sampleId.flatMap { SampleAfterVisits.texts[$0] } : nil }

    public func readText(_ raw: String, title: String, visitId: String? = nil) async -> Result<SummaryReading, SummaryError> {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return .failure(.EMPTY) }
        // The demo reads only its own synthetic summary: no real person's words enter a demo.
        if patient.isDemo && text != sample?.trimmingCharacters(in: .whitespacesAndNewlines) { return .failure(.DEMO_ONLY) }
        return await readSummary(text, title: title, visitId: visitId, document: .CLINICAL_NOTE, method: "TEXT")
    }

    /// A photo of the summary, read ON THE DEVICE: its words are recognized here, then read exactly like
    /// pasted text, so every quote is checked against the words on the page. A demo photographs only
    /// its own synthetic summary.
    public func readPhoto(_ input: PhotoInput, title: String, visitId: String? = nil) async -> Result<PhotoOutcome<SummaryReading>, PhotoError> {
        let read = await patient.readPhotoPage(input) { sample }
        guard case .success(let page) = read else { return .failure(read.failure ?? .NOTHING_FOUND) }
        switch await readSummary(page.page.text, title: title, visitId: visitId, document: .REPORT_PHOTO, method: "PHOTO") {
        case .success(let r): return .success(PhotoOutcome(page: page, result: r))
        case .failure: return .failure(.NOTHING_FOUND)
        }
    }

    private func readSummary(_ text: String, title: String, visitId: String?, document: DocumentKind, method: String) async -> Result<SummaryReading, SummaryError> {
        let date = visitId.flatMap { id in loop.visits.first { $0.id == id }?.date }.flatMap { $0 <= today ? $0 : nil } ?? today
        let open = openFacts
        let rules = readAvsRules(text, document: document, title: title, date: date, openFacts: open, drugs: services.data.drugs)
        var model = AvsReading()
        if patient.settings.featureLensModel, await services.device.availability() == .available,
           let reply = await patient.deviceReading(.afterVisit, avsPrompt(open, text: text)) {
            // Device-only port: the summary never reaches the cloud, whatever the Privacy Dial says.
            model = validateAvs(reply, text: text, document: document, title: title, date: date, openFacts: open, drugs: services.data.drugs)
        }
        let reading = mergeReadings(rules, model)
        if reading.isEmpty { return .failure(.NOTHING_FOUND) }
        return .success(SummaryReading(reading: reading, method: method, visitId: visitId, fromModel: reading.count - rules.count))
    }

    /// Saves only what the patient confirmed, then reports the re-screening and runs the proactive
    /// Door Check for each newly planned or started medicine class.
    @discardableResult
    public func save(_ r: SummaryReading, _ choice: SummaryChoice, label: String) async -> SaveOutcome {
        let before = Dictionary((patient.insights?.results.trials ?? []).map { ($0.nctId, $0.group) }, uniquingKeysWith: { a, _ in a })
        patient.saveConfirmedFacts(choice.answers, kind: r.method == "PHOTO" ? .PHOTO : .NOTE, label: label)
        let record = AfterVisitRecord(id: newId(), at: nowIso(), visitId: r.visitId, method: r.method, facts: choice.answers.count,
                                      medications: choice.medications, procedures: choice.procedures, nextVisit: choice.nextVisit)
        let from = r.visitId.flatMap { id in loop.visits.first { $0.id == id } }
        patient.updateVisitLoop { $0.afterVisits = Array(([record] + $0.afterVisits).prefix(20)) }
        if let d = choice.nextVisit, !loop.visits.contains(where: { $0.date == d }) {
            await addVisit(VisitInput(date: d, clinician: from?.clinician ?? "", place: from?.place ?? ""))
        }
        // The controller re-screens synchronously on every change (MAT-11), so insights are current.
        let after = patient.insights
        let saved = Set(choice.answers.map(\.id))
        let rescreened = saved.isEmpty ? 0 : patient.programs.filter { !factsReadBy($0).isDisjoint(with: saved) }.count
        let distances = Dictionary((after?.results.trials ?? []).map { ($0.nctId, $0.distanceKm) }, uniquingKeysWith: { a, _ in a })
        let checks = proactiveDoorChecks(choice.medications.map { MedicationMention(text: $0.drug, status: $0.status) }, alerted: alerts.map(\.therapyClass), drugs: services.data.drugs)
        var raised: [DoorAlert] = []
        for c in checks {
            guard let s = patient.doorCheck(.therapyClass(c.therapyClass), newLine: true) else { continue }
            patient.rememberDoorCheck(DoorCheckSummary(label: c.drug, therapyClass: s.therapyClass, closes: s.closes, opens: s.opens, shifts: s.shifts, before: s.before))
            let start = choice.medications.first { $0.therapyClass == c.therapyClass }?.startOn
            if let a = doorAlert(s, drug: c.drug, distances: distances, today: today, at: nowIso(), startOn: start) { raised.append(a) }
        }
        if !raised.isEmpty { patient.updateVisitLoop { $0 = withAlerts($0, raised) } }
        let rs = after.map { rescreenSummary(before: before, after: $0.results, rescreened: rescreened) } ?? RescreenSummary(rescreened: 0, nowPossible: 0)
        return SaveOutcome(rescreened: rs.rescreened, nowPossible: rs.nowPossible, facts: choice.answers.count, medications: choice.medications.count, alerts: raised)
    }

    public func dismissAlert(_ therapyClass: String) {
        let at = nowIso()
        patient.updateVisitLoop { s in s.alerts = s.alerts.map { var a = $0; if a.therapyClass == therapyClass { a.dismissedAt = at }; return a } }
    }

    /// What goes into the shared brief: the agenda (keys and values only) and the visit date.
    public func briefExtras(_ visit: Visit?) -> [String: JSONValue] {
        var out: [String: JSONValue] = [:]
        let a = agenda
        if !a.isEmpty { out["agenda"] = .array(a.prefix(20).map { VisitLoopJSON.contribution($0, withSource: false) }) }
        if let visit { out["visitDate"] = .string(visit.date) }
        return out
    }

    /// Shares the brief with this agenda through the encrypted Round-Trip link.
    public func shareAgenda(_ visit: Visit?) async throws -> SharedBrief { try await patient.shareBrief(extra: briefExtras(visit)) }

    // MARK: The hybrid extras

    /// The public drug explainer: only the drug's public name from the RxNorm table is asked (never a
    /// dose, a date or a note). A demo never asks the cloud.
    public func explainDrug(_ drug: String, language: String) async -> DrugExplainOutcome {
        guard let prompt = PublicDrugPrompt.make(drug: drug, language: language, table: services.data.drugs) else { return .glossary(therapyClass: nil) }
        let gen = patient.generation
        let r = await services.explainer.explain(prompt, allowCloud: !patient.isDemo)
        await patient.refreshLedger()
        // Public text only, and nothing is written; still, an answer is not shown in another workspace.
        guard let r, gen == patient.generation else { return .glossary(therapyClass: prompt.therapyClass) }
        return .model(text: r.text, source: r.source)
    }

    /// Optional polishing of the agenda's wording, ON THE DEVICE only; failed lines keep their wording.
    public func polishAgenda(_ lines: [AgendaLine], language: String) async -> PolishOutcome {
        guard let prompt = polishPrompt(lines, language: language) else { return .polished([:]) }
        guard await services.device.availability() == .available else { return .unavailable }
        let gen = patient.generation
        // The device-only port: the agenda's lines never go to the cloud.
        let reply = await patient.deviceReading(.agendaPolish, prompt)
        guard gen == patient.generation else { return .polished([:]) }
        return .polished(validatePolish(lines, reply))
    }
}

/// "What is capecitabine?": what answered the public question.
public enum DrugExplainOutcome: Sendable, Equatable {
    case model(text: String, source: InferenceSource)
    /// No model answered: the built-in entry for the drug's class (visitLoop_drugGlossary_<class>).
    case glossary(therapyClass: String?)
}

/// The agenda's wording polished on the device: accepted rewrites by line ID, or no model here.
public enum PolishOutcome: Sendable, Equatable {
    case polished([String: String])
    case unavailable
}
