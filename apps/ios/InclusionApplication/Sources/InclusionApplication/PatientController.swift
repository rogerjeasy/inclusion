// The patient workspace (mirror apps/web/src/application/patient/PatientProvider.tsx and the Android
// PatientController): opens the vault of whoever is signed in (and of the person they care for),
// keeps the state, derives results and simulators, and runs every patient action. Each change is
// saved at once, to the vault it belongs to.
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
    public let telemetry: TelemetryPort?
    public let pressure: PressurePort?
    public let notifications: NotificationsPort?
    public let push: PushPort?
    public let preferences: PreferencesPort?
    public let copy: NotificationCopy
    /// Uniform [0, 1) from a CSPRNG (randomized response, profile ids).
    public let random: @Sendable () -> Double
    /// Results Before the Call: the public test explainer and HealthKit's new clinical records.
    public let explainer: ExplainerPort
    public let healthResults: HealthResultsPort?
    /// The trial glossary's patterns (packages/conformance/records/glossary.json), for report words.
    public let glossary: Glossary?
    /// On-device text recognition for photos (Report Snap, the paper report, the After-Visit Summary).
    public let pageReader: PageReaderPort?
    /// Patient-portal connect (REC-03) and the results re-pull (RBC-02), when wired up.
    public var portal: PortalPort? = nil
    public var resultsPortal: ResultsPortalPort? = nil

    public init(openVault: @escaping @Sendable (String) -> VaultPort, ledger: LedgerPort, trials: TrialsPort, judge: JudgePort, device: DeviceModelPort,
                relay: BriefRelayPort, reports: ReportsPort, config: ConfigPort, data: RecordsData, clock: Clock, medical: MedicalRecordsPort? = nil,
                telemetry: TelemetryPort? = nil, pressure: PressurePort? = nil, notifications: NotificationsPort? = nil, push: PushPort? = nil,
                preferences: PreferencesPort? = nil, copy: NotificationCopy = NotificationCopy(quiet: "Inclusion has an update", reminder: "Inclusion has an update"),
                random: @escaping @Sendable () -> Double = { Double.random(in: 0..<1) },
                explainer: ExplainerPort = NoExplainer(), healthResults: HealthResultsPort? = nil, glossary: Glossary? = nil,
                pageReader: PageReaderPort? = nil) {
        self.openVault = openVault; self.ledger = ledger; self.trials = trials; self.judge = judge; self.device = device
        self.relay = relay; self.reports = reports; self.config = config; self.data = data; self.clock = clock; self.medical = medical
        self.telemetry = telemetry; self.pressure = pressure; self.notifications = notifications; self.push = push
        self.preferences = preferences; self.copy = copy; self.random = random
        self.explainer = explainer; self.healthResults = healthResults; self.glossary = glossary; self.pageReader = pageReader
    }
}

public enum ImportError: String, Error, Sendable { case NOT_JSON, NOT_FHIR, EMPTY, DEMO_ONLY, NOTHING_FOUND, NOT_EXPORT, TOO_LARGE }
public enum TravelError: String, Error, Sendable { case ZIP_INVALID, ZIP_UNKNOWN }
public struct ImportSummary: Sendable, Equatable { public let facts: Int, notes: Int, fromModel: Int }

/// Why a device-only model feature can't answer right now; the UI says it plainly.
public enum DeviceAnswer<T: Sendable & Equatable>: Sendable, Equatable {
    case ok(T)
    case notUnderstood
    /// The on-device model isn't ready (see Model Readiness).
    case unavailable
    /// Turned off for now by Remote Config.
    case off
}

public enum ReminderResult: Sendable, Equatable { case set(String), denied, tooLate, failed }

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
    public private(set) var modelWarm = false
    public private(set) var ledger: [LedgerEntry] = []
    public private(set) var answers: [AnswerSet] = []
    public private(set) var doorChecks: [DoorCheckSummary] = []
    public private(set) var timeline: Timeline?
    public private(set) var settings = RemoteSettings.defaults
    public private(set) var profiles = ProfilesIndex.empty
    /// The trials whose group changed with the latest bundle and matter to this person (TRI-06).
    public private(set) var alerts: [GroupShift] = []
    /// Set by the app: a quiet notification is posted only while the app is not on screen.
    public var inForeground = true
    /// Hearth (PRV-14): routes judge calls down the privacy ladder when a circle is open.
    @ObservationIgnored public weak var judgeRouter: (any JudgeRouting)?
    /// Hearth: the open workspace's vault (each profile keeps its own circle in it).
    public var workspaceVault: VaultPort? { ready ? vault : nil }

    let services: PatientServices
    private var vault: VaultPort?
    private var mainVault: VaultPort?
    private var owner: String?
    private var screeningTask: Task<Void, Never>?
    private var saving: Task<Void, Never>?
    private let screener = IncrementalScreener()
    /// Bumped on every session change, profile switch and wipe. Async work captures it and drops its
    /// result if the workspace changed meanwhile, so one person's data never lands in another's.
    private(set) var generation = 0
    /// The workspace generation that started the results portal sign-in (RBC-02).
    var resultsSignInGeneration = -1

    public init(services: PatientServices) { self.services = services }

    public var counts: FactCounts { countFacts(state.facts) }
    public var today: String { services.clock.today() }
    public var bundleVersion: Int? { if case .ready(let b, _, _)? = trialsSync { return b.version }; return nil }
    public var activeProfile: Profile? { profiles.active.flatMap { id in profiles.list.first { $0.id == id } } }

    // MARK: Session and profiles (REC-14)

    public func bindSession(_ user: SessionUser?) {
        guard user?.uid != owner else { return }
        owner = user?.uid
        generation += 1
        screeningTask?.cancel()
        vault = nil; mainVault = nil
        ready = false
        profiles = .empty
        resetWorkspace()
        guard let user else { Task { await services.ledger.bind(nil) }; return }
        let main = services.openVault(user.uid)
        let gen = generation
        Task {
            // Launched in the background while the device is locked: wait for the first unlock.
            guard await waitUntilReadable(main, user.uid, gen) else { return }
            await services.ledger.bind(main)
            let idx = parseProfiles(await main.get(PROFILES_KEY))
            guard owner == user.uid, gen == generation else { return }
            mainVault = main
            profiles = idx
            isDemo = user.anonymous
            await openWorkspace(gen)
            await refreshLedger()
        }
    }

    private func resetWorkspace() {
        // A portal sign-in belongs to the workspace that started it (REC-03, RBC-02).
        services.portal?.cancel(); services.resultsPortal?.cancel()
        state = PatientState(); answers = []; doorChecks = []; timeline = nil; stats = nil; event = nil; alerts = []
        screener.reset()
        recompute()
    }

    private func waitUntilReadable(_ v: VaultPort, _ uid: String, _ gen: Int) async -> Bool {
        var readable = await v.isReadable()
        while !readable {
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            guard owner == uid, gen == generation else { return false }
            readable = await v.isReadable()
        }
        return owner == uid && gen == generation
    }

    /// Opens the vault of the active profile (or the account holder's own) and loads its state.
    private func openWorkspace(_ gen: Int) async {
        guard let uid = owner, let main = mainVault else { return }
        let v = profiles.active == nil ? main : services.openVault(profileOwner(uid, profiles.active))
        guard await waitUntilReadable(v, uid, gen) else { return }
        var loaded = PatientJSON.decode(await v.get(PATIENT_KEY))
        if shouldAutoWipe(loaded, nowIso: services.clock.nowIso()) { await v.wipe(); loaded = PatientState() }
        guard gen == generation else { return }
        vault = v
        loaded.lastUsedAt = services.clock.nowIso()
        ready = true
        commit(loaded)
        resumeIfInterrupted()
    }

    private func saveProfiles() async { await mainVault?.set(PROFILES_KEY, encodeProfiles(profiles)) }

    private func switchTo(_ next: ProfilesIndex) async {
        screeningTask?.cancel()
        await saving?.value
        generation += 1
        let gen = generation
        vault = nil
        profiles = next
        resetWorkspace()
        await saveProfiles()
        await openWorkspace(gen)
    }

    /// Adds a person and opens their (empty) workspace. False when the list is full or the name empty.
    @discardableResult
    public func addProfile(_ label: String) async -> Bool {
        guard let next = InclusionApplication.addProfile(profiles, label, id: newProfileId(services.random), at: services.clock.nowIso()) else { return false }
        await switchTo(next)
        return true
    }

    /// nil opens the account holder's own workspace.
    public func switchProfile(_ id: String?) async {
        let next = InclusionApplication.switchProfile(profiles, id)
        guard next.active != profiles.active else { return }
        await switchTo(next)
    }

    public func renameProfile(_ id: String, _ label: String) async {
        profiles = InclusionApplication.renameProfile(profiles, id, label)
        await saveProfiles()
    }

    /// Erases that person's vault (its key first), then removes them from the list.
    public func removeProfile(_ id: String) async {
        guard let uid = owner, profiles.list.contains(where: { $0.id == id }) else { return }
        let wasActive = profiles.active == id
        if wasActive { await switchTo(InclusionApplication.switchProfile(profiles, nil)) }
        await services.openVault(profileOwner(uid, id)).wipe()
        profiles = InclusionApplication.removeProfile(profiles, id)
        await saveProfiles()
    }

    public func start() {
        Task { await refreshSettings() }
        Task { await refreshModel() }
        Task { await loadTrials() }
        // Amendment Watch is on by default (C2): the shared topic, and quiet (provisional) delivery,
        // which never prompts; a reminder asks for full permission when the person sets one.
        if amendmentWatch {
            let push = services.push, notifications = services.notifications
            Task {
                await push?.setSubscribed(true)
                _ = await notifications?.requestAuthorization(provisional: true)
            }
        }
    }

    /// Fetches Remote Config (at most hourly) and applies it: kill switches act at once.
    public func refreshSettings() async {
        await services.config.refresh()
        settings = services.config.settings()
    }

    /// Checks for a new trial list; returns whether a new one was installed.
    @discardableResult
    public func loadTrials() async -> Bool {
        let sync = await services.trials.sync()
        var p: [CriteriaProgram] = programs
        var updated = false
        if case .ready(_, let u, _) = sync {
            updated = u
            if u || programs.isEmpty { p = await services.trials.programs() }
        }
        trialsSync = sync
        trialsLoading = false
        programs = p
        programsById = Dictionary(p.map { ($0.nctId, $0) }, uniquingKeysWith: { a, _ in a })
        recompute()
        resumeIfInterrupted()
        await refreshLedger()
        return updated
    }

    /// Amendment Watch in the background (TRI-06): a topic ping or a background refresh syncs the
    /// trial list, re-screens on the device (rules and saved answers, no model) and, only if a saved
    /// or possible trial changed group, posts the quiet notification.
    @discardableResult
    public func backgroundRefresh() async -> Bool {
        let updated = await loadTrials()
        return updated && !alerts.isEmpty
    }

    // MARK: State

    private func commit(_ next: PatientState) {
        state = next
        recompute()
        save()
    }

    func update(_ f: (inout PatientState) -> Void) { var s = state; f(&s); commit(s) }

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

    func screenInput() -> ScreenInput {
        ScreenInput(facts: engineFacts(state.facts), trials: programs, profile: profile, verdicts: state.verdicts, now: today, shortlistSize: settings.shortlistSize)
    }

    private func recompute() {
        let facts = engineFacts(state.facts)
        summary = try? summarize(facts, today)
        guard !programs.isEmpty, !facts.isEmpty else { insights = nil; return }
        let input = screenInput()
        // Incremental (MAT-11): only trials whose inputs changed are evaluated again.
        if let r = try? screener.screen(input) {
            insights = PatientInsights(results: r, impacts: (try? oneFactAway(input, r)) ?? [], calendar: (try? eligibilityCalendar(input, r)) ?? [], nearMisses: (try? nearMisses(input, r)) ?? [])
        } else { insights = nil }
        watch()
    }

    private func watch() {
        guard ready, let version = bundleVersion, let insights else { return }
        if state.lastBundleVersion == version, state.lastGroups != nil { return }
        let groups = Dictionary(insights.results.trials.map { ($0.nctId, $0.group) }, uniquingKeysWith: { a, _ in a })
        let newBundle = state.lastBundleVersion != nil && state.lastBundleVersion != version
        let changes = newBundle ? watchChanges(state.lastGroups, groups, version: version, at: services.clock.nowIso()) : []
        if newBundle {
            alerts = watchAlerts(previous: state.lastGroups, next: groups, saved: state.saved)
            state.previousGroups = state.lastGroups
            if !alerts.isEmpty { notifyQuietly() }
        }
        state.lastGroups = groups
        state.lastBundleVersion = version
        state.changes = Array((changes + state.changes).prefix(50))
        save()
    }

    private func notifyQuietly() {
        guard !inForeground, amendmentWatch, let n = services.notifications else { return }
        let prefs = services.preferences
        guard quietNoticeDue(lastAt: prefs?.string(PreferenceKey.lastQuietNotice), now: Date()) else { return }
        prefs?.set(PreferenceKey.lastQuietNotice, services.clock.nowIso())
        let body = services.copy.quiet
        Task { await n.postQuietUpdate(body) }
    }

    func refreshLedger() async { ledger = await services.ledger.list() }

    // MARK: Device model (Lens, interview, Q&A: always on this device)

    private struct DeviceCall { let reply: JSONValue?; let latencyMs: Int; let fallback: RouteFallback }

    private func callDevice(_ task: DeviceTask, _ prompt: String) async -> DeviceCall {
        let started = Date()
        do {
            let reply = try await services.device.generate(task, prompt)
            return DeviceCall(reply: reply, latencyMs: Int(Date().timeIntervalSince(started) * 1000), fallback: .none)
        } catch {
            let busy = "\(error)".localizedCaseInsensitiveContains("rate") || "\(error)".localizedCaseInsensitiveContains("concurrent")
            return DeviceCall(reply: nil, latencyMs: Int(Date().timeIntervalSince(started) * 1000), fallback: busy ? .busy : .error)
        }
    }

    /// One content-free event for a batch of device calls (one import, one answer, one question).
    private func reportDevice(_ calls: [DeviceCall], feature: TelemetryFeature) {
        guard !calls.isEmpty else { return }
        let ok = calls.contains { $0.reply != nil }
        let fallback = calls.first { $0.fallback != .none }?.fallback ?? .none
        sendRouting(RoutingEvent(feature: feature, route: ok ? .ON_DEVICE : .RULES_ONLY, availability: telemetryAvailability(modelAvailability),
                                 latencyMs: calls.reduce(0) { $0 + $1.latencyMs } / calls.count, fallback: fallback))
    }

    private func deviceCall(_ task: DeviceTask, _ prompt: String, feature: TelemetryFeature) async -> JSONValue? {
        let call = await callDevice(task, prompt)
        reportDevice([call], feature: feature)
        return call.reply
    }

    // MARK: Records

    private func add(_ cands: [Candidate], _ kind: SourceKind, _ label: String) {
        let at = services.clock.nowIso()
        update { s in
            s.facts = forge(s.facts, cands, at: at)
            s.sources.append(SourceRecord(kind: kind, label: label, at: at, facts: Set(cands.map(\.id)).count))
        }
    }

    private func lensPass(_ notes: [NoteDoc]) async -> [Candidate] {
        // The model step can be switched off remotely; the rules still read every note.
        guard settings.featureLensModel, await services.device.availability() == .available else { return [] }
        var out: [Candidate] = []
        var calls: [DeviceCall] = []
        for n in notes.prefix(12) {
            let call = await callDevice(.lens, lensPrompt(n.text))
            calls.append(call)
            if let reply = call.reply { out += newOnly(readNote(n), validateLens(reply, n)) }
        }
        reportDevice(calls, feature: .lens) // batched: one event per import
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
        // A demo is a synthetic patient, so it starts with the cloud backup on to show hybrid
        // inference: device first, then the de-identified cloud, each call in the ledger. The person
        // can switch to Device only on the Privacy screen; a later sample keeps that choice.
        if isDemo && state.sampleId == nil { next.privacy = .CLOUD_BACKUP; next.cloudConsentAt = at }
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
        do { return await importResources(try parseFhirText(text), label: label) } catch {
            return .failure(ImportError(rawValue: "\(error)") ?? .NOT_FHIR)
        }
    }

    /// An Apple Health export (REC-04), already read on the device.
    public func importHealthExport(_ read: () throws(HealthExportError) -> [JSONValue], label: String) async -> Result<ImportSummary, ImportError> {
        if isDemo { return .failure(.DEMO_ONLY) }
        do { return await importResources(try read(), label: label) } catch {
            switch error { case .NOT_EXPORT: return .failure(.NOT_EXPORT); case .TOO_LARGE: return .failure(.TOO_LARGE); case .NO_CLINICAL_RECORDS: return .failure(.NOTHING_FOUND) }
        }
    }

    func importResources(_ resources: [JSONValue], label: String, kind: SourceKind = .FILE) async -> Result<ImportSummary, ImportError> {
        let gen = generation
        let imp = mapFhir(resources, now: today, drugs: services.data.drugs)
        let extra = await lensPass(imp.notes)
        guard gen == generation else { return .failure(.NOTHING_FOUND) }
        let all = imp.candidates + extra
        if all.isEmpty { return .failure(.NOTHING_FOUND) }
        add(all, kind, label)
        timeline = imp.timeline
        return .success(ImportSummary(facts: Set(all.map(\.id)).count, notes: imp.notes.count, fromModel: extra.count))
    }

    public func readReport(_ text: String, title: String) async -> Result<ImportSummary, ImportError> {
        if isDemo { return .failure(.DEMO_ONLY) }
        return await readReportText(text, title: title, document: .PATHOLOGY_REPORT, kind: .NOTE)
    }

    /// The Pathology Lens over one report's text (pasted, or recognized on a photo: Photos.swift).
    func readReportText(_ text: String, title: String, document: DocumentKind, kind: SourceKind) async -> Result<ImportSummary, ImportError> {
        let gen = generation
        let doc = NoteDoc(text: text, document: document, title: title, date: today)
        let all = readNote(doc) + (await lensPass([doc]))
        guard gen == generation else { return .failure(.NOTHING_FOUND) }
        if all.isEmpty { return .failure(.NOTHING_FOUND) }
        add(all, kind, title)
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

    // MARK: Daily Pulse (PulseController)

    /// Changes the Daily Pulse part of the encrypted workspace.
    public func updatePulse(_ f: (JSONValue?) -> JSONValue) { update { $0.pulse = f($0.pulse) } }

    // MARK: Guided Fact Interview (REC-12)

    /// Saves one answer the person confirmed, as their own fact.
    public func answerInterview(_ id: String, _ input: FactInput, quote: String? = nil) {
        let q = quote.map { String($0.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300)) }.flatMap { $0.isEmpty ? nil : $0 }
        let source = FactSource(document: .INTAKE, date: today, quote: q)
        update { $0.facts = setFact($0.facts, id, input, by: .PATIENT, at: services.clock.nowIso(), source: source) }
    }

    /// Reads a free-text answer on the device; nothing is saved until the person confirms.
    public func readInterviewAnswer(_ id: String, _ raw: String) async -> DeviceAnswer<InterviewReading> {
        guard let text = cleanAnswer(raw), acceptsFreeText(id) else { return .notUnderstood }
        guard settings.featureInterviewModel else { return .off }
        guard await services.device.availability() == .available else { return .unavailable }
        guard let reply = await deviceCall(.interview, interviewPrompt(id, text), feature: .interview) else { return .notUnderstood }
        return validateInterview(id, reply, text).map(DeviceAnswer.ok) ?? .notUnderstood
    }

    // MARK: Trial Q&A (TRI-10)

    public func askTrial(_ nctId: String, _ raw: String) async -> DeviceAnswer<QaResult> {
        guard let p = programsById[nctId], let question = cleanQuestion(raw) else { return .notUnderstood }
        guard settings.featureTrialQa else { return .off }
        guard await services.device.availability() == .available else { return .unavailable }
        let sources = qaSources(p)
        guard let reply = await deviceCall(.qa, qaPrompt(sources, question), feature: .qa) else { return .ok(.notFound) }
        return .ok(validateQa(reply, sources))
    }

    // MARK: Travel and privacy

    public func setTravel(_ raw: String, radiusKm: Int) -> TravelError? {
        guard let z = normalizeZip(raw) else { return .ZIP_INVALID }
        guard let p = services.data.zip.lookup(z) else { return .ZIP_UNKNOWN }
        update { $0.travel = TravelProfile(zip: z, radiusKm: radiusKm, lat: p.lat, lon: p.lon) }
        return nil
    }

    public func clearTravel() { update { $0.travel = nil } }

    public func setPrivacy(_ mode: PrivacyMode) {
        if mode == .DEVICE_ONLY {
            // Takes effect immediately, even mid-screening: the running batch is dropped and the
            // screening carries on from its last checkpoint on this device only.
            let running = screeningTask
            running?.cancel()
            update { $0.privacy = .DEVICE_ONLY }
            if running != nil { Task { await running?.value; resumeIfInterrupted() } }
        } else {
            let at = services.clock.nowIso()
            update { $0.privacy = .CLOUD_BACKUP; $0.cloudConsentAt = at }
        }
    }

    // MARK: Telemetry and impact (PRV-13, ECO-04)

    /// "Share anonymous usage counts": the person's choice, else the Remote Config default.
    public var telemetryOn: Bool { services.preferences?.bool(PreferenceKey.telemetry) ?? settings.telemetryEnabledDefault }
    /// "Count my screenings toward public totals": opt-in only, never in a demo.
    public var impactOn: Bool { !isDemo && settings.featureImpactCounters && services.preferences?.bool(PreferenceKey.impact) == true }

    public func setTelemetry(_ on: Bool) { services.preferences?.set(PreferenceKey.telemetry, on); bump() }
    public func setImpact(_ on: Bool) { services.preferences?.set(PreferenceKey.impact, on); bump() }

    /// Preferences live outside the observed state: re-publish after a change.
    private func bump() { settings = settings }

    private func sendRouting(_ e: RoutingEvent) {
        guard telemetryOn, let t = services.telemetry else { return }
        Task { await t.routing(e); await refreshLedger() }
    }

    public func countImpact(_ e: ImpactEvent) {
        guard impactOn, let t = services.telemetry else { return }
        Task { await t.impact(e); await refreshLedger() }
    }

    // MARK: Screening

    public func runScreening() {
        guard !running, !programs.isEmpty else { return }
        screeningTask?.cancel()
        running = true; event = nil; stats = nil
        update { $0.screeningPending = true }
        let input = screenInput()
        let version = bundleVersion
        let services = self.services
        let gen = generation
        let demo = isDemo
        let batchSize = settings.judgeBatchSize
        let availability = modelAvailability
        let tally = TallyBox()
        let judge: JudgePort = judgeRouter.map { RoutedJudge(router: $0, local: services.judge) } ?? services.judge
        let routerHandlesPack = judgeRouter?.handlesDemoPack == true
        screeningTask = Task {
            defer { running = false }
            if availability == .available { await services.device.prewarm(); modelWarm = true }
            // Demo: answers prepared in advance for the synthetic patient replace model calls; anything
            // left goes to the live judge, with the dial deciding device only or device then cloud.
            var verdicts = state.verdicts
            var prepared = 0
            var packMissing = false
            var preparedBy: String?
            var preparedKeys: [String] = []
            if demo, !routerHandlesPack, let version {
                let pack = parseDemoPack(await services.trials.demoPack(version))
                let now = services.clock.nowIso()
                packMissing = !packAvailable(pack, bundleVersion: version, nowIso: now, sampleId: state.sampleId)
                if let pv = packVerdicts(pack, sampleId: state.sampleId, facts: input.facts, bundleVersion: version, nowIso: now, today: input.now) {
                    prepared = pv.count
                    preparedKeys = pv.keys.filter { verdicts[$0] == nil }
                    verdicts = pv.merging(verdicts) { _, mine in mine }
                    preparedBy = pack?.model
                }
            }
            guard gen == generation else { return }
            guard let out = try? await InclusionApplication.runScreening(
                facts: input.facts, programs: input.trials, profile: input.profile, verdicts: verdicts, now: input.now,
                // The dial is re-read on every call, so switching it off stops the cloud at once.
                mode: { await MainActor.run { self.state.privacy } },
                judge: judge, shortlistSize: input.shortlistSize, batchSize: batchSize,
                onEvent: { e in await MainActor.run { self.event = e } },
                onCheckpoint: { v in await MainActor.run { if self.generation == gen { self.update { $0.verdicts = v } } } },
                onJudged: { r, v in tally.add(r, v) }
            ) else { return }
            guard gen == generation, !Task.isCancelled else { return }
            let at = services.clock.nowIso()
            var by = state.verdictBy
            for q in preparedKeys { by[q] = .PREPARED }
            by.merge(out.sources) { _, latest in latest }
            update {
                $0.verdicts = out.verdicts
                $0.verdictBy = by
                if let preparedBy { $0.preparedBy = preparedBy }
                $0.screeningPending = false
                $0.lastScreening = ScreeningRecord(at: at, trials: out.stats.trials, judgedOnDevice: out.stats.judgedOnDevice, judgedInCloud: out.stats.judgedInCloud, unknown: out.stats.unknown, bundleVersion: version)
            }
            var s = out.stats
            if demo { s.prepared = prepared; s.packMissing = packMissing }
            stats = s
            event = .done(s)
            if let e = tally.value.event(availability, rulesOnly: s.rulesOnly) { sendRouting(e) }
            countImpact(.screening_run)
            reportPressure(out.results)
            await refreshLedger()
        }
    }

    /// Stops the screening the person started; it does not resume on its own.
    public func cancelScreening() {
        screeningTask?.cancel()
        if state.screeningPending { update { $0.screeningPending = false } }
    }

    /// The system is ending background time: stop here; the checkpoint is saved and the screening
    /// stays pending, so it resumes later.
    public func pauseScreening() { screeningTask?.cancel() }

    /// Resumable screening (MAT-13): a screening interrupted by the app going away, a quota or a
    /// switch of the Privacy Dial continues where its last checkpoint left off. Cached verdicts are
    /// kept, so only the questions not answered yet go to the model.
    public func resumeIfInterrupted() {
        guard ready, !running, state.screeningPending, !programs.isEmpty, counts.confirmed > 0 else { return }
        runScreening()
    }

    /// The app is going to the background: whatever the current batch reached is saved already.
    public var screeningInterruptible: Bool { running }

    // MARK: Criteria Pressure Map (ECO-02)

    public var pressureOn: Bool { state.pressureOptIn && !isDemo && settings.featurePressureMap }

    public func setPressureOptIn(_ on: Bool) { update { $0.pressureOptIn = on; if !on { $0.pressureSentAt = nil } } }

    private func reportPressure(_ results: ScreeningResults) {
        guard pressureOn, let port = services.pressure,
              pressureDue(optedIn: state.pressureOptIn, lastSentAt: state.pressureSentAt, isDemo: isDemo, now: iso(services.clock.nowIso()) ?? Date()),
              let r = pressureReport(results, services.random, memo: state.pressureMemo) else { return }
        update { $0.pressureMemo = r.memo }
        let gen = generation
        Task {
            let sent = await port.send(r.send)
            if sent != .FAILED, gen == generation { update { $0.pressureSentAt = services.clock.nowIso() } }
            await refreshLedger()
        }
    }

    public func pressureMap() async -> PressureMap? {
        guard settings.featurePressureMap, let port = services.pressure else { return nil }
        let totals = await port.totals()
        await refreshLedger()
        return totals.map { estimatePressure($0) }
    }

    // MARK: Door Check, trials, brief

    public func doorCheck(_ q: DoorCheckQuery, newLine: Bool = true) -> DoorCheckSummary? {
        guard let insights else { return nil }
        return runDoorCheck(screenInput(), q, drugs: services.data.drugs, currentOpen: insights.results.trials.filter { $0.group != .notAMatch }.count, newLine: newLine)
    }

    /// Door Check opened from the Visit Loop's proactive alert: the alert's drug, or its class when the
    /// drug's name isn't in the table, so the screen shows the same doors the alert counted.
    public func doorCheck(alert: DoorAlert, newLine: Bool = true) -> DoorCheckSummary? {
        doorCheck(.drug(alert.drug), newLine: newLine) ?? doorCheck(.therapyClass(alert.therapyClass), newLine: newLine)
    }

    public func rememberDoorCheck(_ s: DoorCheckSummary) { doorChecks = Array(([s] + doorChecks.filter { $0.therapyClass != s.therapyClass }).prefix(3)) }

    // MARK: Crossroads

    /// Starting paths from today's possible matches and calendar doors (never a suggestion).
    public func crossroadsDefaults() -> [PathSpec] {
        guard let insights else { return [] }
        let therapy = isDemo ? state.sampleId.flatMap { demoTherapy[$0] } : nil
        let comparator = isDemo ? state.sampleId.flatMap { demoComparator[$0] } : nil
        return defaultPaths(insights.results, insights.calendar, therapy: therapy, comparator: comparator)
    }

    /// The comparison for these paths, computed on the device; nil until they can be compared.
    public func crossroadsCompare(_ paths: [PathSpec], stopAfterMonths: Int) -> ComparisonTable? {
        guard insights != nil, canCompare(paths),
              let r = try? crossroads(screenInput(), toEnginePaths(paths), stopAfterMonths: Double(stopAfterMonths)) else { return nil }
        return buildTable(r, paths, programsById)
    }

    /// The drug the patient typed, as (name, class) from the bundled RxNorm-based table (as Door Check).
    public func crossroadsDrug(_ text: String) -> (name: String, therapyClass: String)? {
        guard let d = services.data.drugs.find(text) else { return nil }
        return (d.name, d.primaryClass)
    }

    public func saveCrossroads(_ s: CrossroadsScenario) { update { $0.crossroads = saveScenario($0.crossroads, s) } }

    public func removeCrossroads(_ id: String) { update { $0.crossroads.removeAll { $0.id == id } } }

    public func setCrossroadsBrief(_ t: ComparisonTable?) {
        let now = services.clock.nowIso()
        update { $0.crossroadsBrief = t.map { keepDoorsOpen($0, createdAt: now) } }
    }

    /// The narrative on the device only: validated sentences, [] when none survived, .unavailable without a model.
    public func narrateCrossroads(_ t: ComparisonTable, language: String) async -> DeviceAnswer<[NarrativeSentence]> {
        guard await services.device.availability() == .available else { return .unavailable }
        // The device-only port: the table never goes to the cloud.
        guard let reply = await callDevice(.crossroads, narrativePrompt(t, language: language)).reply else { return .ok([]) }
        return .ok(validateNarrative(reply, t))
    }

    public func toggleSaved(_ id: String) { update { s in if let i = s.saved.firstIndex(of: id) { s.saved.remove(at: i) } else { s.saved.append(id) } } }

    public func setTrialNote(_ id: String, _ note: String) {
        update { $0.trialNotes[id] = note.trimmingCharacters(in: .whitespaces).isEmpty ? nil : String(note.prefix(2000)) }
    }

    public func sendReport(_ id: String, _ c: ReportCategory, _ comment: String?) async throws {
        try await services.reports.send(nctId: id, category: c, comment: comment)
        await refreshLedger()
    }

    /// `extra`: what Visit Loop adds to the brief (its agenda and the visit date).
    public func buildBriefJSON(extra: [String: JSONValue] = [:]) -> JSONValue? {
        guard let insights else { return nil }
        let base = buildBrief(facts: state.facts, results: insights.results, programs: programs, impacts: insights.impacts, calendar: insights.calendar,
                               doorChecks: doorChecks, createdAt: services.clock.nowIso(), bundleVersion: bundleVersion, crossroads: state.crossroadsBrief)
        let brief = withSymptomStory(base, briefSymptomStory(state.pulse, today: today))
        guard !extra.isEmpty, case .object(var o) = brief else { return brief }
        for (k, v) in extra { o[k] = v }
        return .object(o)
    }

    // MARK: Visit Loop

    /// The ports, for feature controllers built on this one (Visit Loop).
    public var sharedServices: PatientServices { services }

    /// Visit Loop's part of the vault state (visits, summaries, alerts).
    public func updateVisitLoop(_ f: (inout VisitLoopState) -> Void) { update { f(&$0.visitLoop) } }

    /// Values the patient confirmed one by one (After-Visit Summary): theirs now, with their quotes.
    public func saveConfirmedFacts(_ cands: [Candidate], kind: SourceKind, label: String) {
        guard !cands.isEmpty else { return }
        let at = services.clock.nowIso()
        update { s in
            for c in cands {
                s.facts = setFact(s.facts, c.id, FactInput(value: c.value, observedAt: c.observedAt, complete: c.complete == true, qualifier: c.qualifier), by: .PATIENT, at: at, source: c.source)
            }
            s.sources.append(SourceRecord(kind: kind, label: label, at: at, facts: Set(cands.map(\.id)).count))
        }
    }

    /// A device-model call for Visit Loop (always on the device, never the cloud), or nil.
    public func deviceReading(_ task: DeviceTask, _ prompt: String) async -> JSONValue? {
        let call = await callDevice(task, prompt)
        await refreshLedger()
        return call.reply
    }

    /// The Oncologist Brief for the PDF (CARE-01).
    public func briefDocument() -> BriefDocument? {
        guard let insights else { return nil }
        var doc = InclusionApplication.briefDocument(facts: state.facts, results: insights.results, programs: programsById, impacts: insights.impacts,
                                                     calendar: insights.calendar, doorChecks: doorChecks, createdAt: services.clock.nowIso(),
                                                     bundleVersion: bundleVersion, today: today)
        doc.crossroads = state.crossroadsBrief
        doc.symptomStory = briefSymptomStory(state.pulse, today: today)
        return doc
    }

    public func shareBrief(extra: [String: JSONValue] = [:]) async throws -> SharedBrief {
        guard settings.featureShareLink else { throw ImportError.NOTHING_FOUND }
        guard let brief = buildBriefJSON(extra: extra) else { throw ImportError.NOTHING_FOUND }
        let gen = generation
        let ref = try await services.relay.share(brief, ttlDays: BRIEF_TTL_DAYS)
        guard gen == generation else { throw CancellationError() }
        let share = SharedBrief(id: ref.id, key: ref.key, createdAt: services.clock.nowIso(), expiresAt: ref.expiresAt)
        update { $0.shares = Array(([share] + $0.shares).prefix(10)) }
        countImpact(.brief_shared)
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

    // MARK: Reminders and Amendment Watch (MAT-07, PRV-11, TRI-06)

    /// A local reminder the day before a trial may be possible. Its text names no trial.
    public func setReminder(_ nctId: String, date: String) async -> ReminderResult {
        guard let n = services.notifications else { return .failed }
        guard let r = reminder(nctId: nctId, date: date, today: today, body: services.copy.reminder) else { return .tooLate }
        let auth = await n.requestAuthorization(provisional: false)
        guard auth == .allowed || auth == .provisional else { return .denied }
        guard await n.schedule(r) else { return .failed }
        update { $0.reminders[nctId] = date }
        return .set(r.date)
    }

    public func cancelReminder(_ nctId: String) async {
        await services.notifications?.cancel([reminderId(nctId)])
        update { $0.reminders[nctId] = nil }
    }

    /// On by default (C2); a device preference, not health data.
    public var amendmentWatch: Bool { services.preferences?.bool(PreferenceKey.amendmentWatch) ?? true }

    public func setAmendmentWatch(_ on: Bool) async {
        services.preferences?.set(PreferenceKey.amendmentWatch, on)
        bump()
        await services.push?.setSubscribed(on)
        if on { _ = await services.notifications?.requestAuthorization(provisional: true) }
        await refreshLedger()
    }

    // MARK: Model and privacy

    public func refreshModel() async { modelAvailability = await services.device.availability() }

    /// Model Readiness (PRV-07): loads the model now, so the first screening starts faster.
    public func prewarmModel() async {
        await refreshModel()
        guard modelAvailability == .available else { return }
        await services.device.prewarm()
        modelWarm = true
    }

    public func setAutoWipe(_ days: Int?) { update { $0.autoWipeDays = days } }
    public func markAirplaneOffered() { update { $0.airplaneOffered = true } }
    public func dismissChanges() { update { $0.changes = []; $0.previousGroups = nil }; alerts = [] }

    /// Panic Wipe: every workspace on this device (each profile's key first, then its records), the
    /// ledger, and every pending reminder; then a fresh vault for the same owner.
    public func wipe() async {
        // Detach first, before any suspension: no save can reach the old vaults from here on.
        screeningTask?.cancel()
        generation += 1
        let old = vault, main = mainVault, people = profiles.list
        vault = nil; mainVault = nil
        profiles = .empty
        resetWorkspace()
        ledger = []
        await saving?.value // a save already running finishes before the wipe
        await services.ledger.bind(nil)
        if let uid = owner { for p in people { await services.openVault(profileOwner(uid, p.id)).wipe() } }
        await old?.wipe()
        await main?.wipe()
        await services.notifications?.removeAll()
        if let uid = owner {
            let fresh = services.openVault(uid)
            await services.ledger.bind(fresh)
            mainVault = fresh
            vault = fresh
        }
    }
}

/// Collects judge calls from the orchestrator's callbacks (they arrive one at a time).
private final class TallyBox: @unchecked Sendable {
    private let lock = NSLock()
    private var tally = RouteTally()
    func add(_ r: JudgeResult, _ v: [ValidatedVerdict]) {
        lock.lock(); defer { lock.unlock() }
        tally.add(r, questions: v.count)
        if !v.isEmpty && v.allSatisfy({ $0.reason == .malformed || $0.reason == .schemaMismatch }) { tally.malformed() }
    }
    var value: RouteTally { lock.lock(); defer { lock.unlock() }; return tally }
}
