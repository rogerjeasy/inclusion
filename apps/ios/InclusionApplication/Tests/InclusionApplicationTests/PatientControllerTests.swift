import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

enum Files {
    static let conformance: URL = {
        var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while dir.path != "/" {
            let c = dir.appendingPathComponent("packages/conformance")
            if FileManager.default.fileExists(atPath: c.appendingPathComponent("vectors").path) { return c }
            dir = dir.deletingLastPathComponent()
        }
        fatalError("packages/conformance not found")
    }()
    static func text(_ p: String) -> String { try! String(contentsOf: conformance.appendingPathComponent(p), encoding: .utf8) }
    static let programs: [CriteriaProgram] = {
        let dir = conformance.appendingPathComponent("fixtures")
        return try! FileManager.default.contentsOfDirectory(atPath: dir.path).filter { $0.hasSuffix(".json") && !$0.contains("duplicate") }.sorted()
            .map { try! JSONDecoder().decode(CriteriaProgram.self, from: Data(contentsOf: dir.appendingPathComponent($0))) }
    }()
}

struct TestData: RecordsData {
    let drugs = DrugTable.parse(Files.text("records/drugs.json"))
    let zip = ZipIndex(Files.text("records/zip-centroids.txt"))
    func sample(_ id: String) -> SamplePatient? { SamplePatient.parse(Files.text("records/patients/\(id).json")) }
}

actor MemoryVault: VaultPort {
    var map: [String: JSONValue] = [:]
    var wiped = false
    func get(_ k: String) -> JSONValue? { map[k] }
    func set(_ k: String, _ v: JSONValue) { map[k] = v }
    func delete(_ k: String) { map[k] = nil }
    func wipe() { map = [:]; wiped = true }
}

actor MemoryLedger: LedgerPort {
    var entries: [LedgerEntry] = []
    func bind(_ v: VaultPort?) { entries = [] }
    func append(_ e: NewLedgerEntry) { entries.append(LedgerEntry(id: "\(entries.count)", at: "t", e)) }
    func list() -> [LedgerEntry] { entries }
}

final class FakeJudge: JudgePort, @unchecked Sendable {
    var available = true
    var calls = 0
    var modes: [PrivacyMode] = []
    var batchSizes: [Int] = []
    func judge(_ s: DeidentifiedSummary, _ b: JudgeBatch, _ m: PrivacyMode) async -> JudgeResult {
        calls += 1; modes.append(m); batchSizes.append(b.questions.count)
        if !available { return JudgeResult(reply: .error(.sdk), source: nil) }
        let arr = b.questions.map { "{\"id\":\"\($0.label)\",\"verdict\":\"UNKNOWN\",\"facts\":[]}" }.joined(separator: ",")
        return JudgeResult(reply: .text("[\(arr)]"), source: .ON_DEVICE)
    }
}

final class FakeRelay: BriefRelayPort, @unchecked Sendable {
    var shared: [JSONValue] = []
    var replies: [JSONValue] = []
    func share(_ b: JSONValue, ttlDays: Int) async throws -> SealedBriefRef { shared.append(b); return SealedBriefRef(id: "id", key: "k", expiresAt: "2099-01-01T00:00:00Z") }
    func answers(id: String, key: String) async throws -> [JSONValue] { replies }
}

struct NoModel: DeviceModelPort {
    func availability() async -> ModelAvailability { .unavailable }
    func prewarm() async {}
    func generate(_ t: DeviceTask, _ p: String) async throws -> JSONValue { throw ImportError.NOTHING_FOUND }
}
/// An on-device model stand-in: answers each task with a fixed reading and counts the calls.
final class FakeDevice: DeviceModelPort, @unchecked Sendable {
    var readings: [DeviceTask: JSONValue] = [:]
    var calls: [DeviceTask] = []
    var prewarms = 0
    func availability() async -> ModelAvailability { .available }
    func prewarm() async { prewarms += 1 }
    func generate(_ t: DeviceTask, _ p: String) async throws -> JSONValue {
        calls.append(t)
        guard let r = readings[t] else { throw ImportError.NOTHING_FOUND }
        return r
    }
}
final class FakeConfig: ConfigPort, @unchecked Sendable {
    var value = RemoteSettings.defaults
    func settings() -> RemoteSettings { value }
    func refresh() async {}
}
typealias NoConfig = FakeConfig
final class MemoryPrefs: PreferencesPort, @unchecked Sendable {
    var map: [String: Any] = [:]
    func bool(_ k: String) -> Bool? { map[k] as? Bool }
    func set(_ k: String, _ v: Bool?) { map[k] = v }
    func string(_ k: String) -> String? { map[k] as? String }
    func set(_ k: String, _ v: String?) { map[k] = v }
}
final class FakeTelemetry: TelemetryPort, @unchecked Sendable {
    var routing: [RoutingEvent] = []
    var impacts: [ImpactEvent] = []
    func routing(_ e: RoutingEvent) async { routing.append(e) }
    func impact(_ e: ImpactEvent) async { impacts.append(e) }
}
final class FakeNotifications: NotificationsPort, @unchecked Sendable {
    var auth = NotificationAuth.allowed
    var scheduled: [LocalReminder] = []
    var cancelled: [String] = []
    var quiet: [String] = []
    var removedAll = false
    func authorization() async -> NotificationAuth { auth }
    func requestAuthorization(provisional: Bool) async -> NotificationAuth { auth }
    func schedule(_ r: LocalReminder) async -> Bool { scheduled.append(r); return true }
    func cancel(_ ids: [String]) async { cancelled += ids }
    func removeAll() async { removedAll = true }
    func postQuietUpdate(_ body: String) async { quiet.append(body) }
    var timed: [String: Date] = [:]
    func scheduleAt(id: String, at: Date, body: String) async -> Bool { timed[id] = at; return true }
}
final class FakePush: PushPort, @unchecked Sendable { var states: [Bool] = []; func setSubscribed(_ on: Bool) async { states.append(on) } }
final class FakePressure: PressurePort, @unchecked Sendable {
    var sent: [PressureCategory] = []
    var counts: [String: Int]? = [:]
    func send(_ c: PressureCategory) async -> PressureSendResult { sent.append(c); return .SENT }
    func totals() async -> [String: Int]? { counts }
}
struct NoReports: ReportsPort { func send(nctId: String, category: ReportCategory, comment: String?) async throws {} }
struct FixedClock: Clock { func nowIso() -> String { "2026-11-15T10:00:00Z" }; func today() -> String { "2026-11-15" } }
final class PackBox: @unchecked Sendable { var pack: JSONValue? }

final class BundleBox: @unchecked Sendable {
    var version = 4
    var programs = Files.programs
    var updated = true
}

struct FixtureTrials: TrialsPort {
    var box = PackBox()
    var bundle = BundleBox()
    func demoPack(_ v: Int) async -> JSONValue? { box.pack }
    func sync() async -> TrialsSync { .ready(InstalledBundle(version: bundle.version, sha256: String(repeating: "a", count: 64), trials: bundle.programs.count, namedQuery: "q", builtAt: "2026-11-14T00:00:00Z"), updated: bundle.updated, stale: false) }
    func programs() async -> [CriteriaProgram] { bundle.programs }
}

final class VaultBox: @unchecked Sendable {
    var vaults: [String: MemoryVault] = [:]
    func vaultFor(_ uid: String) -> MemoryVault { if let v = vaults[uid] { return v }; let v = MemoryVault(); vaults[uid] = v; return v }
}

@MainActor
struct PatientControllerTests {
    let box = VaultBox()
    let judge = FakeJudge()
    let relay = FakeRelay()
    let packs = PackBox()
    let bundle = BundleBox()
    let config = FakeConfig()
    let prefs = MemoryPrefs()
    let telemetry = FakeTelemetry()
    let notifications = FakeNotifications()
    let push = FakePush()
    let pressure = FakePressure()

    func controller(medical: MedicalRecordsPort? = nil, device: DeviceModelPort = NoModel()) -> PatientController {
        let box = self.box
        return PatientController(services: PatientServices(
            openVault: { uid in box.vaultFor(uid) },
            ledger: MemoryLedger(), trials: FixtureTrials(box: packs, bundle: bundle), judge: judge, device: device, relay: relay, reports: NoReports(),
            config: config, data: TestData(), clock: FixedClock(), medical: medical, telemetry: telemetry, pressure: pressure,
            notifications: notifications, push: push, preferences: prefs, copy: NotificationCopy(quiet: "Inclusion has an update", reminder: "soon"),
            random: { 0.5 }))
    }

    func settle() async { for _ in 0..<50 { await Task.yield() }; try? await Task.sleep(nanoseconds: 50_000_000) }

    func started(_ user: SessionUser = SessionUser(uid: "demo", anonymous: true), medical: MedicalRecordsPort? = nil, device: DeviceModelPort = NoModel()) async -> PatientController {
        let c = controller(medical: medical, device: device)
        c.start(); c.bindSession(user)
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { await settle() }
        return c
    }

    @Test func sampleThenConfirmThenScreenOnDevice() async {
        let c = await started()
        #expect(c.ready && c.isDemo && c.programs.count == Files.programs.count)
        let s = c.loadSample("rosa")
        #expect(s.facts > 10)
        #expect(c.state.facts.values.allSatisfy { $0.status == .EXTRACTED })
        #expect(c.insights == nil)
        c.confirmAllFacts()
        #expect(c.insights != nil)
        c.runScreening()
        for _ in 0..<100 where c.running { await settle() }
        #expect(c.stats?.trials == Files.programs.count)
        // A demo starts with the cloud backup on: device first, then the de-identified cloud.
        #expect(judge.calls > 0 && judge.modes.allSatisfy { $0 == .CLOUD_BACKUP })
        #expect(c.stats?.judgedOnDevice == c.stats?.questions)
        #expect((c.stats?.settledByRules ?? 0) > 0, "the settle-* fixtures hold questions rules answer")
        #expect(c.state.verdictBy.values.contains(.RULES) && c.state.verdictBy.values.contains(.ON_DEVICE))
        await settle()
        let saved = PatientJSON.decode(await box.vaults["demo"]!.get(PATIENT_KEY))
        #expect(saved.verdicts == c.state.verdicts && saved.lastScreening != nil)
        #expect(saved.verdictBy == c.state.verdictBy)
    }

    @Test func aDemoStartsOnTheCloudBackupAndALaterSampleKeepsThePersonsChoice() async {
        let c = await started()
        #expect(c.state.privacy == .DEVICE_ONLY)
        c.loadSample("rosa")
        #expect(c.state.privacy == .CLOUD_BACKUP && c.state.cloudConsentAt != nil)
        c.setPrivacy(.DEVICE_ONLY)
        c.loadSample("mei")
        #expect(c.state.privacy == .DEVICE_ONLY, "the person switched it off; a later sample keeps that")
        c.setPrivacy(.CLOUD_BACKUP)
        #expect(c.state.privacy == .CLOUD_BACKUP, "the dial works in a demo")
        let account = await started(SessionUser(uid: "acct", anonymous: false))
        account.loadSample("rosa")
        #expect(account.state.privacy == .DEVICE_ONLY, "only a demo turns the backup on by itself")
    }

    @Test func withoutAModelScreeningIsRulesOnly() async {
        judge.available = false
        let c = await started()
        c.loadSample("rosa"); c.confirmAllFacts(); c.runScreening()
        for _ in 0..<100 where c.running { await settle() }
        #expect(judge.calls == 1 && c.stats?.rulesOnly == true)
    }

    /// Apple Health stand-in: one synthetic patient's resources, and a count of reads.
    final class FakeHealth: MedicalRecordsPort, @unchecked Sendable {
        let resources: String
        var reads = 0
        init(_ resources: String) { self.resources = resources }
        func status() -> MedicalRecordsStatus { .available }
        func requestAccess() async -> Bool { true }
        func read() async throws -> String { reads += 1; return resources }
    }

    @Test func healthRecordsBecomeFactsForAccountsButNeverEnterADemo() async throws {
        let rosa = try #require(TestData().sample("rosa"))
        guard case .array(let entries)? = rosa.bundle["entry"] else { Issue.record("no entries"); return }
        let resources = entries.compactMap { e -> String? in
            guard case .object(let o) = e, let r = o["resource"] else { return nil }
            return (try? JSONEncoder().encode(r)).flatMap { String(data: $0, encoding: .utf8) }
        }
        let text = "[" + resources.joined(separator: ",") + "]"

        let health = FakeHealth(text)
        let a = await started(SessionUser(uid: "u1", anonymous: false), medical: health)
        #expect(a.medicalRecordsAvailable)
        if case .success(let s) = await a.importMedicalRecords(label: "Apple Health") { #expect(s.facts > 10) } else { Issue.record("import failed") }

        let inDemo = FakeHealth(text)
        let d = await started(medical: inDemo)
        if case .failure(let e) = await d.importMedicalRecords(label: "Apple Health") { #expect(e == .DEMO_ONLY) } else { Issue.record("expected DEMO_ONLY") }
        #expect(inDemo.reads == 0, "a demo never reads the phone's records")

        let empty = await started(SessionUser(uid: "u2", anonymous: false), medical: FakeHealth("[]"))
        if case .failure(let e) = await empty.importMedicalRecords(label: "Apple Health") { #expect(e == .NOTHING_FOUND) } else { Issue.record("expected NOTHING_FOUND") }
    }

    @Test func demoCannotImportRealRecordsAndVaultsAreSeparate() async {
        let c = await started()
        if case .failure(let e) = await c.readReport("HER2 IHC 1+", title: "x") { #expect(e == .DEMO_ONLY) } else { Issue.record("expected DEMO_ONLY") }
        let a = await started(SessionUser(uid: "u1", anonymous: false))
        if case .success(let s) = await a.readReport("HER2 IHC 2+, ISH not amplified. ER positive (80%).", title: "Biopsy") { #expect(s.facts == 2) } else { Issue.record("import failed") }
        await settle()
        a.bindSession(SessionUser(uid: "u2", anonymous: false))
        for _ in 0..<50 where !a.ready { await settle() }
        #expect(a.state.facts.isEmpty)
        #expect(PatientJSON.decode(await box.vaults["u1"]!.get(PATIENT_KEY)).facts.count == 2)
    }

    @Test func aDemoWithThePackMakesNoModelCall() async throws {
        let server = await started(SessionUser(uid: "operator", anonymous: true))
        server.loadSample("rosa"); server.confirmAllFacts(); server.runScreening()
        for _ in 0..<100 where server.running { await settle() }
        let callsBefore = judge.calls
        #expect(callsBefore > 0)
        packs.pack = .object(["v": 1, "bundleVersion": 4, "builtAt": "2026-11-15T08:00:00Z", "model": "m",
                              "samples": .object(["rosa": .object(["signature": .string(factsSignature(engineFacts(server.state.facts))),
                                                                   "verdicts": .object(server.state.verdicts.mapValues { .string($0.rawValue) })])])])
        let c = await started()
        c.loadSample("rosa"); c.confirmAllFacts()
        c.runScreening()
        for _ in 0..<100 where c.running || c.stats == nil { await settle() }
        #expect(judge.calls == callsBefore)
        #expect((c.stats?.prepared ?? 0) > 0 && c.stats?.packMissing == false)
        #expect(c.insights?.results.trials.map(\.group) == server.insights?.results.trials.map(\.group))
        #expect(c.state.verdictBy.values.contains(.PREPARED) && c.state.preparedBy == "m")
    }

    @Test func aDemoWithoutAPackSaysSoAndJudgesLive() async {
        let c = await started()
        c.loadSample("rosa"); c.confirmAllFacts(); c.runScreening()
        for _ in 0..<100 where c.running || c.stats == nil { await settle() }
        #expect(c.stats?.prepared == 0 && c.stats?.packMissing == true)
        #expect(judge.calls > 0)
    }

    @Test func factsSignaturesMatchTheWeb() throws {
        for id in SamplePatient.ids {
            let s = try #require(TestData().sample(id))
            let expected = try #require(RecordsJSON.parse(Files.text("records/expected/\(id).json")))
            let now = expected["now"]!.stringValue!
            let imp = mapFhir(try resourcesOf(s.bundle), now: now, drugs: TestData().drugs)
            let store = InclusionRecords.confirmAll(forge([:], imp.candidates + s.intake, at: now), at: now)
            #expect(factsSignature(engineFacts(store)) == expected["signature"]?.stringValue, "\(id)")
        }
    }

    @Test func travelPrivacyWipe() async {
        let c = await started(SessionUser(uid: "acct", anonymous: false))
        #expect(c.setTravel("12", radiusKm: 100) == .ZIP_INVALID)
        #expect(c.setTravel("00000", radiusKm: 100) == .ZIP_UNKNOWN)
        #expect(c.setTravel("02115", radiusKm: 100) == nil)
        c.setPrivacy(.CLOUD_BACKUP)
        #expect(c.state.cloudConsentAt != nil)
        await c.wipe()
        #expect(await box.vaults["acct"]!.wiped && c.state.travel == nil)
    }

    @Test func briefSharedAndOnlyValidAnswersOffered() async throws {
        let c = await started()
        c.loadSample("mei"); c.confirmAllFacts()
        let brief = try #require(c.buildBriefJSON())
        #expect(brief["v"] == 1 && (brief["facts"]?.arrayValue?.isEmpty == false))
        let share = try await c.shareBrief()
        relay.replies = [RecordsJSON.parse(#"{"v":1,"answeredAt":"x","answers":[{"fact":"ecog","value":1},{"fact":"ecog","value":9},{"fact":"nope","value":1}]}"#)!]
        #expect(await c.checkAnswers() == 1)
        c.applyAnswer(share, c.answers[0].reply.answers[0])
        #expect(c.state.facts["ecog"]?.status == .CONFIRMED)
    }

    @Test func doorCheckNamesTheClass() async throws {
        let c = await started()
        c.loadSample("rosa"); c.confirmAllFacts()
        let s = try #require(c.doorCheck(.drug("Enhertu")))
        #expect(s.therapyClass == "ADC_TOPO1" && s.closes.allSatisfy { !$0.spans.isEmpty })
        #expect(c.doorCheck(.drug("vitamin c")) == nil)
    }

    @Test func stateRoundTripsAndManifestRules() {
        var s = PatientState()
        s.privacy = .CLOUD_BACKUP; s.cloudConsentAt = "t"; s.saved = ["NCT1"]; s.autoWipeDays = 30
        s.verdicts = ["q1": .applies, "q2": .unknown]; s.verdictBy = ["q1": .PREPARED, "q2": .IN_CLOUD]; s.preparedBy = "gemini-x"
        s.shares = [SharedBrief(id: "a", key: "b", createdAt: "c", expiresAt: "d")]
        #expect(PatientJSON.decode(PatientJSON.encode(s)) == s)
        s.cloudConsentAt = nil
        #expect(PatientJSON.decode(PatientJSON.encode(s)).privacy == .DEVICE_ONLY)
        let m = RecordsJSON.parse(#"{"scope":"oncology-us","version":4,"path":"/bundles/oncology-us-v4.bundle","sha256":"\#(String(repeating: "a", count: 64))","bytes":10,"trials":485,"schemaVersion":"facts-onc-1","namedQuery":"oncology-us-trials","builtAt":"2026-11-15T12:33:47.681Z"}"#)!
        let manifest = parseManifest(m)
        #expect(manifest != nil)
        #expect(planSync(nil, manifest!) == .download && planSync(installedFrom(manifest!), manifest!) == .keep)
        #expect(isStale("2026-10-01T00:00:00Z", nowIso: "2026-11-15T00:00:00Z"))
    }
}

@MainActor
struct SessionIsolationTests {
    @Test func anImportThatFinishesAfterASessionChangeIsDropped() async {
        let t = PatientControllerTests()
        let c = await t.started(SessionUser(uid: "a", anonymous: false))
        async let result = c.readReport("HER2 IHC 1+. ER negative (0%).", title: "x")
        c.bindSession(SessionUser(uid: "b", anonymous: false))
        _ = await result
        for _ in 0..<50 where !c.ready { await t.settle() }
        await t.settle()
        #expect(c.state.facts.isEmpty)
        #expect(PatientJSON.decode(await t.box.vaults["b"]?.get(PATIENT_KEY)).facts.isEmpty)
    }
}
