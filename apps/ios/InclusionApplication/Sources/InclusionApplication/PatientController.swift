// The patient workspace (mirror apps/web/src/application/patient/PatientProvider.tsx and the Android
// PatientController): opens the vault of whoever is signed in, keeps the state, derives results and
// simulators, and runs every patient action. Each change is saved at once, to the vault it belongs to.
import Foundation
import InclusionDomain
import InclusionRecords
import Observation

public protocol RecordsData: Sendable {
    var drugs: DrugTable { get }
    var zip: ZipIndex { get }
    func sample(_ id: String) -> SamplePatient?
}

public struct PatientServices: Sendable {
    public let openVault: @Sendable (String) -> VaultPort
    public let ledger: LedgerPort
    public let trials: TrialsPort
    public let judge: JudgePort
    public let device: DeviceModelPort
    public let relay: BriefRelayPort
    public let reports: ReportsPort
    public let config: ConfigPort
    public let data: RecordsData
    public let clock: Clock
    /// The phone's clinical records (Apple Health), when available.
    public let medical: MedicalRecordsPort?
    public init(openVault: @escaping @Sendable (String) -> VaultPort, ledger: LedgerPort, trials: TrialsPort, judge: JudgePort, device: DeviceModelPort,
                relay: BriefRelayPort, reports: ReportsPort, config: ConfigPort, data: RecordsData, clock: Clock, medical: MedicalRecordsPort? = nil) {
        self.openVault = openVault; self.ledger = ledger; self.trials = trials; self.judge = judge; self.device = device
        self.relay = relay; self.reports = reports; self.config = config; self.data = data; self.clock = clock; self.medical = medical
    }
}

public enum ImportError: String, Error, Sendable { case NOT_JSON, NOT_FHIR, EMPTY, DEMO_ONLY, NOTHING_FOUND }
public enum TravelError: String, Error, Sendable { case ZIP_INVALID, ZIP_UNKNOWN }
public struct ImportSummary: Sendable, Equatable { public let facts: Int, notes: Int, fromModel: Int }

public struct PatientInsights: Sendable {
    public let results: ScreeningResults
    public let impacts: [FactImpact]
    public let calendar: [CalendarEntry]
    public let nearMisses: [NearMiss]
}

public struct AnswerSet: Sendable { public let share: SharedBrief; public let reply: CareTeamReply }

public let BRIEF_TTL_DAYS = 7

@MainActor @Observable
public final class PatientController {
    public private(set) var ready = false
    public private(set) var isDemo = false
    public private(set) var state = PatientState()
    public private(set) var trialsSync: TrialsSync?
    public private(set) var trialsLoading = true
    public private(set) var programs: [CriteriaProgram] = []
    public private(set) var programsById: [String: CriteriaProgram] = [:]
    public private(set) var insights: PatientInsights?
    public private(set) var summary: DeidentifiedSummary?
    public private(set) var running = false
    public private(set) var event: ScreeningEvent?
    public private(set) var stats: ScreeningStats?
    public private(set) var modelAvailability: ModelAvailability?
    public private(set) var ledger: [LedgerEntry] = []
    public private(set) var answers: [AnswerSet] = []
    public private(set) var doorChecks: [DoorCheckSummary] = []
    public private(set) var timeline: Timeline?

    private let services: PatientServices
    private var vault: VaultPort?
    private var owner: String?
    private var screeningTask: Task<Void, Never>?
    private var saving: Task<Void, Never>?
    /// Bumped on every session change and wipe. Async work captures it and drops its result if the
    /// session changed meanwhile, so one user's data can never land in another's state or vault.
    private var generation = 0

    public init(services: PatientServices) { self.services = services }

    public var counts: FactCounts { countFacts(state.facts) }
    public var today: String { services.clock.today() }
    public var bundleVersion: Int? { if case .ready(let b, _, _)? = trialsSync { return b.version }; return nil }

    // MARK: Session

    public func bindSession(_ user: SessionUser?) {
        guard user?.uid != owner else { return }
        owner = user?.uid
        generation += 1
        screeningTask?.cancel()
        vault = nil
        ready = false
        state = PatientState(); answers = []; doorChecks = []; timeline = nil; stats = nil; event = nil
        recompute()
        guard let user else { Task { await services.ledger.bind(nil) }; return }
        let v = services.openVault(user.uid)
        let gen = generation
        Task {
            var loaded = PatientJSON.decode(await v.get(PATIENT_KEY))
            if shouldAutoWipe(loaded, nowIso: services.clock.nowIso()) { await v.wipe(); loaded = PatientState() }
            await services.ledger.bind(v)
            guard owner == user.uid, gen == generation else { return }
            vault = v
            isDemo = user.anonymous
            loaded.lastUsedAt = services.clock.nowIso()
            ready = true
            commit(loaded)
            await refreshLedger()
        }
    }

    public func start() {
        Task { await services.config.refresh() }
        Task { await refreshModel() }
        Task {
            let sync = await services.trials.sync()
            var p: [CriteriaProgram] = []
            if case .ready = sync { p = await services.trials.programs() }
            trialsSync = sync
            trialsLoading = false
            programs = p
            programsById = Dictionary(p.map { ($0.nctId, $0) }, uniquingKeysWith: { a, _ in a })
            recompute()
        }
    }

    // MARK: State

    private func commit(_ next: PatientState) {
        state = next
        recompute()
        save()
    }

    private func update(_ f: (inout PatientState) -> Void) { var s = state; f(&s); commit(s) }

    /// Serialized, newest-wins, bound to the vault the state belongs to.
    private func save() {
        guard let v = vault else { return }
        let snapshot = PatientJSON.encode(state)
        let previous = saving
        let gen = generation
        saving = Task { [weak self] in
            await previous?.value
            guard await MainActor.run(body: { self?.generation == gen }) else { return }
            await v.set(PATIENT_KEY, snapshot)
        }
    }

    private var profile: LocationProfile? { state.travel.map { LocationProfile(lat: $0.lat, lon: $0.lon, radiusKm: Double($0.radiusKm)) } }

    private func screenInput() -> ScreenInput {
        ScreenInput(facts: engineFacts(state.facts), trials: programs, profile: profile, verdicts: state.verdicts, now: today, shortlistSize: services.config.shortlistSize())
    }

    private func recompute() {
        let facts = engineFacts(state.facts)
        summary = try? summarize(facts, today)
        guard !programs.isEmpty, !facts.isEmpty else { insights = nil; return }
        let input = screenInput()
        if let r = try? screen(input) {
            insights = PatientInsights(results: r, impacts: (try? oneFactAway(input, r)) ?? [], calendar: (try? eligibilityCalendar(input, r)) ?? [], nearMisses: (try? nearMisses(input, r)) ?? [])
        } else { insights = nil }
        watch()
    }

    private func watch() {
        guard ready, let version = bundleVersion, let insights else { return }
        if state.lastBundleVersion == version, state.lastGroups != nil { return }
        let groups = Dictionary(insights.results.trials.map { ($0.nctId, $0.group) }, uniquingKeysWith: { a, _ in a })
        let changes = state.lastBundleVersion != nil && state.lastBundleVersion != version ? watchChanges(state.lastGroups, groups, version: version, at: services.clock.nowIso()) : []
        state.lastGroups = groups
        state.lastBundleVersion = version
        state.changes = Array((changes + state.changes).prefix(50))
        save()
    }

    private func refreshLedger() async { ledger = await services.ledger.list() }

    // MARK: Records

    private func add(_ cands: [Candidate], _ kind: SourceKind, _ label: String) {
        let at = services.clock.nowIso()
        update { s in
            s.facts = forge(s.facts, cands, at: at)
            s.sources.append(SourceRecord(kind: kind, label: label, at: at, facts: Set(cands.map(\.id)).count))
        }
    }

    private func lensPass(_ notes: [NoteDoc]) async -> [Candidate] {
        guard await services.device.availability() == .available else { return [] }
        var out: [Candidate] = []
        for n in notes.prefix(12) {
            if let reply = try? await services.device.readText(lensPrompt(n.text)) { out += newOnly(readNote(n), validateLens(reply, n)) }
        }
        await refreshLedger()
        return out
    }

    @discardableResult
    public func loadSample(_ id: String) -> ImportSummary {
        guard let s = services.data.sample(id), let resources = try? resourcesOf(s.bundle) else { return ImportSummary(facts: 0, notes: 0, fromModel: 0) }
        let at = services.clock.nowIso()
        let imp = mapFhir(resources, now: today, drugs: services.data.drugs)
        screeningTask?.cancel()
        // A sample replaces whatever is on the device: synthetic data never mixes with anything else.
        var next = PatientState()
        next.privacy = state.privacy; next.cloudConsentAt = state.cloudConsentAt; next.autoWipeDays = state.autoWipeDays
        next.facts = forge([:], imp.candidates + s.intake, at: at)
        next.sources = [SourceRecord(kind: .SAMPLE, label: s.name, at: at, facts: Set(imp.candidates.map(\.id)).count)]
        next.travel = services.data.zip.lookup(s.zip).map { TravelProfile(zip: s.zip, radiusKm: s.radiusKm, lat: $0.lat, lon: $0.lon) }
        next.lastUsedAt = at
        next.sampleId = s.id
        stats = nil; event = nil; doorChecks = []; timeline = imp.timeline
        commit(next)
        return ImportSummary(facts: Set(imp.candidates.map(\.id)).count, notes: imp.notes.count, fromModel: 0)
    }

    /// Whether the phone offers clinical records at all (the Records screen hides the card if not).
    public var medicalRecordsAvailable: Bool { services.medical?.status() == .available }

    /**
     Reads the phone's clinical records (REC-01). Never in a demo: on a real phone they are the
     person's own records, and a demo holds synthetic data only (AGENTS.md §2.4).
     */
    public func importMedicalRecords(label: String) async -> Result<ImportSummary, ImportError> {
        if isDemo { return .failure(.DEMO_ONLY) }
        guard let port = services.medical, port.status() == .available else { return .failure(.NOTHING_FOUND) }
        _ = await port.requestAccess()
        guard let text = try? await port.read(), text != "[]" else { return .failure(.NOTHING_FOUND) }
        return await importFhir(text, label: label)
    }

    public func importFhir(_ text: String, label: String) async -> Result<ImportSummary, ImportError> {
        if isDemo { return .failure(.DEMO_ONLY) }
        let gen = generation
        do {
            let imp = mapFhir(try parseFhirText(text), now: today, drugs: services.data.drugs)
            let extra = await lensPass(imp.notes)
            guard gen == generation else { return .failure(.NOTHING_FOUND) }
            let all = imp.candidates + extra
            if all.isEmpty { return .failure(.NOTHING_FOUND) }
            add(all, .FILE, label)
            timeline = imp.timeline
            return .success(ImportSummary(facts: Set(all.map(\.id)).count, notes: imp.notes.count, fromModel: extra.count))
        } catch {
            return .failure(ImportError(rawValue: "\(error)") ?? .NOT_FHIR)
        }
    }

    public func readReport(_ text: String, title: String) async -> Result<ImportSummary, ImportError> {
        if isDemo { return .failure(.DEMO_ONLY) }
        let gen = generation
        let doc = NoteDoc(text: text, document: .PATHOLOGY_REPORT, title: title, date: today)
        let all = readNote(doc) + (await lensPass([doc]))
        guard gen == generation else { return .failure(.NOTHING_FOUND) }
        if all.isEmpty { return .failure(.NOTHING_FOUND) }
        add(all, .NOTE, title)
        return .success(ImportSummary(facts: Set(all.map(\.id)).count, notes: 1, fromModel: all.filter { $0.method == .DEVICE_MODEL }.count))
    }

    // MARK: Facts

    public func confirm(_ id: String) { update { $0.facts = confirmFact($0.facts, id, at: services.clock.nowIso()) } }
    public func confirmAllFacts() { update { $0.facts = InclusionRecords.confirmAll($0.facts, at: services.clock.nowIso()) } }
    public func setValue(_ id: String, _ input: FactInput) { update { $0.facts = setFact($0.facts, id, input, by: .PATIENT, at: services.clock.nowIso()) } }
    public func remove(_ id: String) { update { $0.facts = removeFact($0.facts, id) } }
    public func resolve(_ id: String, _ c: Candidate) { update { $0.facts = resolveConflict($0.facts, id, c, at: services.clock.nowIso()) } }

    public func applyTimeline(_ t: Timeline) {
        let at = services.clock.nowIso()
        let cands = timelineCandidates(t, at: today)
        timeline = t
        update { s in
            var f = forge(s.facts, cands, at: at)
            for c in cands { f = confirmFact(f, c.id, at: at) }
            s.facts = f
        }
    }

    public func setTravel(_ raw: String, radiusKm: Int) -> TravelError? {
        guard let z = normalizeZip(raw) else { return .ZIP_INVALID }
        guard let p = services.data.zip.lookup(z) else { return .ZIP_UNKNOWN }
        update { $0.travel = TravelProfile(zip: z, radiusKm: radiusKm, lat: p.lat, lon: p.lon) }
        return nil
    }

    public func clearTravel() { update { $0.travel = nil } }

    public func setPrivacy(_ mode: PrivacyMode) {
        // The demo never uses the cloud: its questions are answered by the demo pack (cost control).
        if isDemo && mode == .CLOUD_BACKUP { return }
        if mode == .DEVICE_ONLY {
            screeningTask?.cancel() // takes effect immediately, even mid-screening
            update { $0.privacy = .DEVICE_ONLY }
        } else {
            let at = services.clock.nowIso()
            update { $0.privacy = .CLOUD_BACKUP; $0.cloudConsentAt = at }
        }
    }

    // MARK: Screening

    public func runScreening() {
        guard !running, !programs.isEmpty else { return }
        screeningTask?.cancel()
        running = true; event = nil; stats = nil
        let input = screenInput()
        let version = bundleVersion
        let services = self.services
        let gen = generation
        let demo = isDemo
        screeningTask = Task {
            defer { running = false }
            // Demo: answers prepared in advance replace model calls; leftovers stay on the device.
            var verdicts = state.verdicts
            var prepared = 0
            if demo, let version {
                let pack = parseDemoPack(await services.trials.demoPack(version))
                if let pv = packVerdicts(pack, sampleId: state.sampleId, facts: input.facts, bundleVersion: version, nowIso: services.clock.nowIso()) {
                    prepared = pv.count
                    verdicts = pv.merging(verdicts) { _, mine in mine }
                }
            }
            guard gen == generation else { return }
            guard let out = try? await InclusionApplication.runScreening(
                facts: input.facts, programs: input.trials, profile: input.profile, verdicts: verdicts, now: input.now,
                mode: { [weak self] in await MainActor.run { demo ? .DEVICE_ONLY : (self?.state.privacy ?? .DEVICE_ONLY) } },
                judge: services.judge, shortlistSize: input.shortlistSize,
                onEvent: { [weak self] e in await MainActor.run { self?.event = e } },
                onCheckpoint: { [weak self] v in await MainActor.run { if self?.generation == gen { self?.update { $0.verdicts = v } } } }
            ) else { return }
            guard gen == generation, !Task.isCancelled else { return }
            let at = services.clock.nowIso()
            update {
                $0.verdicts = out.verdicts
                $0.lastScreening = ScreeningRecord(at: at, trials: out.stats.trials, judgedOnDevice: out.stats.judgedOnDevice, judgedInCloud: out.stats.judgedInCloud, unknown: out.stats.unknown, bundleVersion: version)
            }
            var s = out.stats
            if demo { s.prepared = prepared }
            stats = s
            event = .done(s)
            await refreshLedger()
        }
    }

    public func cancelScreening() { screeningTask?.cancel() }

    // MARK: Door Check, trials, brief

    public func doorCheck(_ q: DoorCheckQuery, newLine: Bool = true) -> DoorCheckSummary? {
        guard let insights else { return nil }
        return runDoorCheck(screenInput(), q, drugs: services.data.drugs, currentOpen: insights.results.trials.filter { $0.group != .notAMatch }.count, newLine: newLine)
    }

    public func rememberDoorCheck(_ s: DoorCheckSummary) { doorChecks = Array(([s] + doorChecks.filter { $0.therapyClass != s.therapyClass }).prefix(3)) }

    public func toggleSaved(_ id: String) { update { s in if let i = s.saved.firstIndex(of: id) { s.saved.remove(at: i) } else { s.saved.append(id) } } }

    public func setTrialNote(_ id: String, _ note: String) {
        update { $0.trialNotes[id] = note.trimmingCharacters(in: .whitespaces).isEmpty ? nil : String(note.prefix(2000)) }
    }

    public func sendReport(_ id: String, _ c: ReportCategory, _ comment: String?) async throws {
        try await services.reports.send(nctId: id, category: c, comment: comment)
        await refreshLedger()
    }

    public func buildBriefJSON() -> JSONValue? {
        guard let insights else { return nil }
        return buildBrief(facts: state.facts, results: insights.results, programs: programs, impacts: insights.impacts, calendar: insights.calendar,
                          doorChecks: doorChecks, createdAt: services.clock.nowIso(), bundleVersion: bundleVersion)
    }

    public func shareBrief() async throws -> SharedBrief {
        guard let brief = buildBriefJSON() else { throw ImportError.NOTHING_FOUND }
        let gen = generation
        let ref = try await services.relay.share(brief, ttlDays: BRIEF_TTL_DAYS)
        guard gen == generation else { throw CancellationError() }
        let share = SharedBrief(id: ref.id, key: ref.key, createdAt: services.clock.nowIso(), expiresAt: ref.expiresAt)
        update { $0.shares = Array(([share] + $0.shares).prefix(10)) }
        await refreshLedger()
        return share
    }

    @discardableResult
    public func checkAnswers() async -> Int {
        let now = iso(services.clock.nowIso()) ?? Date()
        var found: [AnswerSet] = []
        let gen = generation
        for share in state.shares where (iso(share.expiresAt) ?? .distantPast) > now {
            for raw in (try? await services.relay.answers(id: share.id, key: share.key)) ?? [] {
                if let r = parseReply(raw), !r.answers.isEmpty { found.append(AnswerSet(share: share, reply: r)) }
            }
        }
        guard gen == generation else { return 0 }
        answers = found
        await refreshLedger()
        return found.reduce(0) { $0 + $1.reply.answers.count }
    }

    public func applyAnswer(_ share: SharedBrief, _ a: CareTeamAnswer) {
        let source = FactSource(document: .CARE_TEAM, date: today, ref: "brief/\(share.id)")
        update { $0.facts = setFact($0.facts, a.fact, FactInput(value: a.value, observedAt: a.observedAt), by: .CARE_TEAM, at: services.clock.nowIso(), source: source) }
    }

    public func markReviewed(_ share: SharedBrief) {
        let at = services.clock.nowIso()
        update { s in s.shares = s.shares.map { var x = $0; if x.id == share.id { x.reviewedAt = at }; return x } }
    }

    // MARK: Model and privacy

    public func refreshModel() async { modelAvailability = await services.device.availability() }
    public func setAutoWipe(_ days: Int?) { update { $0.autoWipeDays = days } }
    public func markAirplaneOffered() { update { $0.airplaneOffered = true } }
    public func dismissChanges() { update { $0.changes = [] } }

    /// Panic Wipe: the vault's key first, then its records; then a fresh vault for the same owner.
    public func wipe() async {
        // Detach first, before any suspension: no save can reach the old vault from here on.
        screeningTask?.cancel()
        generation += 1
        let old = vault
        vault = nil
        state = PatientState(); answers = []; doorChecks = []; timeline = nil; stats = nil; event = nil; ledger = []
        recompute()
        await saving?.value // a save already running finishes before the wipe
        await services.ledger.bind(nil)
        await old?.wipe()
        if let uid = owner {
            let fresh = services.openVault(uid)
            await services.ledger.bind(fresh)
            vault = fresh
        }
    }

}
