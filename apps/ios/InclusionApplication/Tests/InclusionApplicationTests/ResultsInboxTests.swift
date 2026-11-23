// Results Before the Call on iOS: the demo feed, calm mode, adding values, door announcements, the
// agenda export, the explainer, HealthKit deltas, and the workspace guard (a delivery read while the
// workspace changes is dropped, never saved in either workspace).
import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

final class FakeExplainer: ExplainerPort, @unchecked Sendable {
    var answer: Explanation?
    var prompts: [String] = []
    var allowed: [Bool] = []
    func explain(_ prompt: PublicTestPrompt, allowCloud: Bool) async -> Explanation? { prompts.append(prompt.text); allowed.append(allowCloud); return answer }
}

/// HealthKit stand-in: returns its delta after an optional pause (so a test can switch workspace).
final class FakeHealth: HealthResultsPort, @unchecked Sendable {
    var delta: HealthDelta?
    var gate: (() async -> Void)?
    var anchors: [String?] = []
    func changes(since anchor: String?) async -> HealthDelta? {
        anchors.append(anchor)
        if let gate { await gate() }
        return delta
    }
    func observe(_ onChange: @escaping @Sendable () -> Void) -> @Sendable () -> Void { {} }
}

@MainActor
struct ResultsInboxTests {
    let t = PatientControllerTests()

    func controller(explainer: ExplainerPort = NoExplainer(), health: HealthResultsPort? = nil) -> PatientController {
        let box = t.box
        return PatientController(services: PatientServices(
            openVault: { box.vaultFor($0) }, ledger: MemoryLedger(), trials: FixtureTrials(box: t.packs, bundle: t.bundle), judge: t.judge,
            device: NoModel(), relay: t.relay, reports: NoReports(), config: t.config, data: TestData(), clock: FixedClock(),
            notifications: t.notifications, random: { 0.5 }, explainer: explainer, healthResults: health,
            glossary: Glossary(json: Files.text("records/glossary.json"))))
    }

    func started(_ user: SessionUser, explainer: ExplainerPort = NoExplainer(), health: HealthResultsPort? = nil) async -> PatientController {
        let c = controller(explainer: explainer, health: health)
        c.start(); c.bindSession(user)
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { await t.settle() }
        return c
    }

    @Test func demoFeedDeliversOnlyWhatIsNewAndReadsTheReportVerbatim() async throws {
        let c = await started(SessionUser(uid: "demo", anonymous: true))
        c.loadSample("rosa")
        #expect(c.results.labs.contains { $0.code == "anc" && $0.value == 2.1 })
        guard case .new(let first) = await c.checkResults() else { Issue.record("no delivery"); return }
        let d1 = try #require(c.results.deliveries.first { $0.id == first })
        #expect(Set(d1.labs.map(\.code)) == ["anc", "cea", "hemoglobin", "platelets", "wbc"])
        #expect(Set(d1.candidates.map(\.id)) == ["anc", "hemoglobin", "platelets"])
        guard case .new(let second) = await c.checkResults() else { Issue.record("no second delivery"); return }
        let d2 = try #require(c.results.deliveries.first { $0.id == second })
        #expect(d2.reports.first?.reading.changes.first == "New 6 mm nodule in the left upper lobe, too small to characterize.")
        let keys = c.resultsQuestions(d2).map(\.key)
        #expect(keys.contains("inbox.q.whatChanged") && keys.contains("inbox.q.labChange") && keys.contains("inbox.q.term"))
        #expect(await c.checkResults() == .nothingNew(backfill: 0))
        await t.settle()
        let saved = PatientJSON.decode(await t.box.vaults["demo"]!.get(PATIENT_KEY))
        #expect(saved.results?.deliveries.count == 2 && saved.results?.demoCursor == 2)
    }

    @Test func calmModeHoldsAndTheTeamCallingReleases() async {
        let c = await started(SessionUser(uid: "demo", anonymous: true))
        c.loadSample("rosa")
        c.setCalmMode(.AFTER_CALL)
        _ = await c.checkResults()
        #expect(c.resultsHeld == 1 && c.resultsUnread == 0)
        #expect(c.results.remindAt != nil)
        #expect(c.resultsAgenda(now: iso("2026-11-15T12:00:00Z")!).map(\.messageKey) == ["inbox.agenda.held"])
        c.resultsTeamCalled()
        #expect(c.resultsHeld == 0 && c.resultsUnread == 1 && c.results.remindAt == nil)
    }

    @Test func addingValuesConfirmsTheNewestLabAndAnnouncesDoors() async throws {
        let c = await started(SessionUser(uid: "demo", anonymous: true))
        c.loadSample("rosa"); c.confirmAllFacts()
        _ = await c.checkResults()
        guard case .new(let id) = await c.checkResults() else { Issue.record("no delivery"); return }
        let added = try #require(c.addResultsToFacts(id))
        #expect(added.status == .ADDED && added.doors != nil)
        #expect(c.state.facts["anc"]?.value == .number(1.8) && c.state.facts["anc"]?.status == .CONFIRMED)
        #expect(c.state.facts["anc"]?.conflicts.isEmpty == true)
        #expect(c.addResultsToFacts(id) == nil, "a delivery is added once")
        let manual = Delivery(
            id: "x", at: "2026-11-15T10:00:00Z", source: .DEMO, label: "p",
            labs: [LabValue(code: "anc", value: 1.8, unit: "10*3/uL", date: "2026-11-19", low: 1.5, high: 8)], reports: [], backfill: 0,
            candidatesJSON: [], status: .ADDED,
            doors: ResultDoorChanges(opened: [], closed: [], shifted: [], rules: [RuleFlips(category: .bloodCount, nowPass: ["N1", "N2"], nowFail: [])]))
        let history = [LabValue(code: "anc", value: 0.9, unit: "10*3/uL", date: "2026-11-06", low: 1.5, high: 8)] + manual.labs
        let a = doorAnnouncements(manual, history: history)
        #expect(a.count == 1 && a[0].back && a[0].nowPass == ["N1", "N2"])
    }

    @Test func explainerAsksOnlyThePublicNameAndFallsBackToTheGlossary() async {
        let ex = FakeExplainer()
        let c = await started(SessionUser(uid: "demo", anonymous: true), explainer: ex)
        #expect(await c.explainTest("cea", language: "en") == .glossary)
        ex.answer = Explanation(text: "CEA is a protein some cancers make.", source: .IN_CLOUD)
        #expect(await c.explainTest("cea", language: "en") == .model(text: "CEA is a protein some cancers make.", source: .IN_CLOUD))
        #expect(await c.explainTest("my value 4.1", language: "en") == .glossary)
        #expect(ex.prompts.count == 2 && ex.prompts.allSatisfy { $0.contains("carcinoembryonic antigen (CEA)") })
    }

    @Test func healthKitDeltasAreReadForAccountsButNeverInADemo() async {
        let health = FakeHealth()
        health.delta = HealthDelta(resources: demoFeed("rosa")[0].resources, anchor: "a1")
        let demo = await started(SessionUser(uid: "demo2", anonymous: true), health: health)
        #expect(await demo.importResultsFile("[]", name: "x") == .demoOnly)
        #expect(health.anchors.isEmpty)
        let c = await started(SessionUser(uid: "acct", anonymous: false), health: health)
        guard case .new = await c.checkResults() else { Issue.record("no delivery"); return }
        #expect(c.results.healthAnchor == "a1" && c.results.deliveries.first?.source == .HEALTH)
        health.delta = HealthDelta(resources: [], anchor: "a2")
        #expect(await c.checkResults() == .nothingNew(backfill: 0))
        #expect(health.anchors == [nil, "a1"] && c.results.healthAnchor == "a2")
    }

    @Test func aDeliveryReadWhileTheWorkspaceChangesIsDroppedEverywhere() async throws {
        let health = FakeHealth()
        health.delta = HealthDelta(resources: demoFeed("rosa")[0].resources, anchor: "a1")
        let c = await started(SessionUser(uid: "acct", anonymous: false), health: health)
        #expect(await c.addProfile("Mom"))
        let mom = try #require(c.activeProfile)
        // The read pauses inside HealthKit; meanwhile the person switches back to their own workspace.
        health.gate = { await MainActor.run { Task { await c.switchProfile(nil) } }; try? await Task.sleep(nanoseconds: 200_000_000) }
        #expect(await c.checkResults() == .dropped)
        await t.settle()
        let momState = PatientJSON.decode(await t.box.vaults["acct.p.\(mom.id)"]?.get(PATIENT_KEY))
        let ownState = PatientJSON.decode(await t.box.vaults["acct"]?.get(PATIENT_KEY))
        #expect(momState.results == nil && ownState.results == nil && c.state.results == nil)
    }

    @Test func mergeKeepsWhatChangedMeanwhile() async {
        let snapshot = ResultsVault()
        let outcome = await ingest(
            snapshot, facts: [:], resources: demoFeed("rosa")[0].resources, source: .DEMO, label: "p", id: "d1",
            nowIso: "2026-11-15T10:00:00Z", today: "2026-11-15", drugs: TestData().drugs)
        var latest = setCalm(ResultsVault(), .EXPLAIN)
        latest.deliveries = [Delivery(id: "d0", at: "2026-11-14T10:00:00Z", source: .FILE, label: "f", labs: [], reports: [], backfill: 0, candidatesJSON: [], status: .SEEN)]
        let merged = mergeOutcome(latest: latest, snapshot: snapshot, outcome: outcome)
        #expect(merged.calm == .EXPLAIN && merged.deliveries.map(\.id) == ["d1", "d0"] && merged.labs.count == 5)
        #expect(mergeOutcome(latest: merged, snapshot: snapshot, outcome: outcome) == merged, "merging twice adds nothing")
    }

    @Test func stateRoundTripsThroughTheVaultShape() async {
        var s = PatientState()
        let outcome = await ingest(
            ResultsVault(), facts: [:], resources: demoFeed("rosa")[1].resources, source: .DEMO, label: "p", id: "d1",
            nowIso: "2026-11-15T10:00:00Z", today: "2026-11-15", drugs: TestData().drugs)
        s.results = outcome.results
        #expect(PatientJSON.decode(PatientJSON.encode(s)).results == outcome.results)
        #expect(outcome.results.deliveries.first?.candidates.isEmpty == false)
    }
}
