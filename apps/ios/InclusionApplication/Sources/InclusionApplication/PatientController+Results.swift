// Results Before the Call on the patient workspace (mirror apps/web/src/application/results/
// ResultsProvider.tsx). Every async path captures the workspace generation before its first await and
// drops its result if the user, profile or demo changed meanwhile; a delivery is merged into the
// latest results state, never written over it from a stale snapshot.
import Foundation
import InclusionDomain
import InclusionRecords

public enum ResultsCheck: Sendable, Equatable {
    case new(id: String)
    case nothingNew(backfill: Int)
    /// No source to check: no HealthKit on this device, or nothing granted.
    case noSource
    case demoOnly
    case notFhir
    case failed
    /// The workspace changed while the results were read: nothing was saved anywhere.
    case dropped
    /// The portal sign-in has ended (no usable refresh token): connect again.
    case reconnect
}

public enum ExplainOutcome: Sendable, Equatable {
    case model(text: String, source: InferenceSource)
    /// No model answered: the precompiled glossary entry (resultsTests_<id>_body) is shown.
    case glossary
}

extension PatientController {
    /// The results inbox (seeded from the facts and, for a sample patient, its records, on first use).
    public var results: ResultsVault {
        state.results ?? seedResults(state.facts, sample: state.sampleId.flatMap(services.data.sample))
    }

    public var reportGlossary: ReportGlossary { ReportGlossary(glossary: services.glossary) }

    public var resultsUnread: Int { unread(results).filter { $0.status == .NEW }.count }
    public var resultsHeld: Int { unread(results).filter { $0.status == .HELD }.count }
    /// Calm mode's reminder is due, or was given while results are still held (as on the web).
    public var resultsReminderDue: Bool {
        reminderDue(results, nowIso: services.clock.nowIso()) || (results.remindedAt != nil && resultsHeld > 0)
    }
    /// Trials whose doors moved with results added since the Doors section was last opened.
    public var resultsDoorNews: [String] { doorNews(results) }

    private func newDeliveryId() -> String { "d-\(Int(services.random() * 1e12))-\(results.deliveries.count)" }

    /// The on-device model's copy of a report's impression and comparison (ONLY_ON_DEVICE), or nil.
    nonisolated static func readNarrativeOnDevice(_ device: DeviceModelPort, _ text: String) async -> String? {
        guard await device.availability() == .available,
              let reply = try? await device.generate(.narrative, narrativePrompt(text)),
              let data = try? JSONEncoder().encode(reply) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// Diffs, reads and stores one delivery; dropped if the workspace changed before it was read.
    func ingestResults(_ resources: [JSONValue], source: DeliverySource, label: String, anchor: String? = nil,
                       gen: Int, afterMerge: ((inout ResultsVault) -> Void)? = nil) async -> ResultsCheck {
        var snapshot = results
        if let anchor { snapshot.healthAnchor = anchor }
        let base = results
        let outcome = await ingest(
            snapshot, facts: state.facts, resources: resources, source: source, label: label, id: newDeliveryId(),
            nowIso: services.clock.nowIso(), today: today, drugs: services.data.drugs,
            readWithModel: { [device = services.device] text in await PatientController.readNarrativeOnDevice(device, text) })
        guard gen == generation else { return .dropped }
        update { s in
            let latest = s.results ?? base
            var merged = mergeOutcome(latest: latest, snapshot: base, outcome: outcome)
            afterMerge?(&merged)
            s.results = merged
        }
        await refreshLedger()
        await syncHoldReminder()
        switch outcome {
        case .new(let d, _): return .new(id: d.id)
        case .nothingNew(_, let backfill): return .nothingNew(backfill: backfill)
        }
    }

    /**
     Checks for new results. A demo plays the next synthetic delivery for its sample patient; an
     account reads what HealthKit added since the last check (never in a demo: AGENTS.md §2.4).
     */
    public func checkResults() async -> ResultsCheck {
        let gen = generation
        if isDemo {
            let feed = demoFeed(state.sampleId ?? "")
            let cursor = results.demoCursor ?? 0
            guard cursor < feed.count else { return .nothingNew(backfill: 0) }
            let next = feed[cursor]
            return await ingestResults(next.resources, source: .DEMO, label: next.label, gen: gen) { $0.demoCursor = cursor + 1 }
        }
        if let session = results.portal, let portal = services.resultsPortal {
            let pulled: PortalPull?
            do { pulled = try await portal.pull(session) } catch { return .failed }
            guard let pulled else { return .reconnect }
            guard gen == generation else { return .dropped }
            return await ingestResults(pulled.resources, source: .PORTAL, label: portal.name, gen: gen) { $0.portal = pulled.session }
        }
        guard let health = services.healthResults else { return .noSource }
        guard let delta = await health.changes(since: results.healthAnchor) else { return .noSource }
        guard gen == generation else { return .dropped }
        if delta.resources.isEmpty {
            update { s in var r = s.results ?? self.results; r.healthAnchor = delta.anchor; s.results = r }
            return .nothingNew(backfill: 0)
        }
        return await ingestResults(delta.resources, source: .HEALTH, label: "Apple Health", anchor: delta.anchor, gen: gen)
    }

    /// A FHIR file the person picked, read on the device.
    public func importResultsFile(_ text: String, name: String) async -> ResultsCheck {
        if isDemo { return .demoOnly }
        guard let resources = try? parseFhirText(text) else { return .notFhir }
        return await ingestResults(resources, source: .FILE, label: name, gen: generation)
    }

    /// Starts watching HealthKit for new clinical records (accounts only). Returns a stopper.
    public func observeHealthResults(onNew: @escaping @MainActor (ResultsCheck) -> Void) -> (@Sendable () -> Void)? {
        guard !isDemo, let health = services.healthResults else { return nil }
        return health.observe { [weak self] in
            Task { @MainActor in
                guard let self, !self.isDemo else { return }
                onNew(await self.checkResults())
            }
        }
    }

    /// The patient adds a delivery's values to their facts; returns the delivery with its door changes.
    @discardableResult
    public func addResultsToFacts(_ id: String) -> Delivery? {
        guard var d = results.deliveries.first(where: { $0.id == id }), d.status != .ADDED else { return nil }
        let at = services.clock.nowIso()
        let candidates = d.candidates
        d.doors = doorsFor(screenInput(), state.facts, candidates, at: at)
        d.status = .ADDED
        d.addedAt = at
        let added = d
        update { s in
            var r = s.results ?? self.results
            r.deliveries = r.deliveries.map { $0.id == id ? added : $0 }
            s.results = r
            if !candidates.isEmpty {
                s.facts = factsWith(s.facts, candidates, at: at)
                let kind: SourceKind = added.source == .DEMO ? .SAMPLE : added.source == .FILE ? .FILE : .PORTAL
                s.sources.append(SourceRecord(kind: kind, label: added.label, at: at, facts: Set(candidates.map(\.id)).count))
            }
        }
        return added
    }

    private func changeResults(_ f: (ResultsVault) -> ResultsVault) {
        let current = results
        update { s in s.results = f(s.results ?? current) }
        Task { await syncHoldReminder() }
    }

    public func setCalmMode(_ mode: CalmMode) { changeResults { setCalm($0, mode) } }
    public func resultsTeamCalled() { changeResults(release) }
    public func resultsRemindLater() { let now = services.clock.nowIso(); changeResults { snooze($0, nowIso: now) } }

    /// The patient left the inbox: what it showed as new is now opened.
    public func resultsMarkAllSeen() {
        guard results.deliveries.contains(where: { $0.status == .NEW }) else { return }
        changeResults(markAllSeen)
    }

    /// The patient opened the Doors section: the Doors tab stops showing door news.
    public func resultsDoorsSeen() {
        guard !resultsDoorNews.isEmpty else { return }
        let now = services.clock.nowIso()
        changeResults { markDoorsSeen($0, at: now) }
    }

    /**
     Calm mode's reminder on a timer: one quiet local notification at `remindAt` (two days after
     results were held), moved by "Remind me later" and cancelled once the team has called or calm
     mode is off. The notification knows only the quiet copy, never which result.
     */
    public func syncHoldReminder() async {
        guard let n = services.notifications else { return }
        let now = iso(services.clock.nowIso()) ?? Date()
        if let at = holdReminderAt(results), at > now {
            _ = await n.scheduleAt(id: HOLD_REMINDER_ID, at: at, body: services.copy.quiet)
        } else if holdReminderAt(results) == nil {
            await n.cancel([HOLD_REMINDER_ID])
        }
    }

    /// The questions' heading for the care team, naming the next visit's clinician when known.
    public func resultsQuestionsHeading() -> ResultQuestion {
        questionsHeading(nextVisit(state.visitLoop, today: today))
    }

    /**
     Calm mode's reminder, when New results opens after it is due: the timed notification already
     came (syncHoldReminder), and the person is looking at the inbox, so nothing more is posted. This
     notes that it was given; the card keeps asking whether the team has called.
     */
    public func markHeldReminderGiven() async {
        guard reminderDue(results, nowIso: services.clock.nowIso()) else { return }
        let now = services.clock.nowIso()
        changeResults { var r = $0; r.remindedAt = now; return r }
    }

    /// "What is a CEA test?": only the test's public name is ever asked.
    public func explainTest(_ testId: String, language: String) async -> ExplainOutcome {
        guard let prompt = PublicTestPrompt.make(testId: testId, language: language) else { return .glossary }
        let r = await services.explainer.explain(prompt, allowCloud: !isDemo)
        await refreshLedger()
        return r.map { .model(text: $0.text, source: $0.source) } ?? .glossary
    }

    public func resultsQuestions(_ d: Delivery) -> [ResultQuestion] {
        deliveryQuestions(d, history: results.labs, terms: reportGlossary)
    }

    /// What the new results add to the next visit's agenda (Visit Loop).
    public func resultsAgenda(now: Date = Date()) -> [AgendaContribution] {
        resultsAgendaItems(state.results, now: now, terms: reportGlossary)
    }
}
