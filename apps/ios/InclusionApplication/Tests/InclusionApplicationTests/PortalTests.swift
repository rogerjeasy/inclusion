// Patient-portal connect (REC-03) and the results re-pull (RBC-02) on iOS: the demo gate, a foreign
// or cancelled redirect, the workspace guard (a sign-in started in one workspace never lands in
// another), the refresh-token session sealed in the vault, and HealthKit background wakes.
import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

private let rosaResources: [JSONValue] = (try? resourcesOf(TestData().sample("rosa")!.bundle)) ?? []
private let goodRedirect = URL(string: "app.inclusion://portal/callback?code=c&state=s1")!

/// A portal stand-in: one pending sign-in with state "s1"; counts what reached it.
final class FakePortal: PortalPort, ResultsPortalPort, @unchecked Sendable {
    let name = "Test portal"
    let synthetic: Bool
    var pending = false
    var begins = 0, completes = 0, pulls = 0, cancels = 0
    var pullResult: PortalPull?
    init(synthetic: Bool = true) { self.synthetic = synthetic }

    func begin() async throws -> URL { begins += 1; pending = true; return URL(string: "https://portal.example/authorize?state=s1")! }
    func isOwnRedirect(_ redirect: URL) -> Bool { pending && redirect.absoluteString.contains("state=s1") }
    func cancel() { cancels += 1; pending = false }
    func complete(_ redirect: URL) async throws -> [JSONValue] {
        completes += 1
        guard pending else { throw PortalError.EXPIRED }
        pending = false
        return rosaResources
    }
    func complete(_ redirect: URL) async throws -> PortalPull {
        let r: [JSONValue] = try await complete(redirect)
        return PortalPull(resources: r, session: ["iss": "https://portal.example/r4", "token": "https://portal.example/token", "patient": "p1", "refresh": "r1"])
    }
    func pull(_ session: JSONValue) async throws -> PortalPull? { pulls += 1; return pullResult }
}

final class FakeHealthWake: HealthResultsPort, @unchecked Sendable {
    var background: [Bool] = []
    func changes(since anchor: String?) async -> HealthDelta? { HealthDelta(resources: [], anchor: "a1") }
    func observe(_ onChange: @escaping @Sendable () -> Void) -> @Sendable () -> Void { {} }
    func setBackgroundDelivery(_ on: Bool) async -> Bool { background.append(on); return true }
}

@MainActor
struct PortalTests {
    let t = PatientControllerTests()

    func controller(_ portal: FakePortal, health: HealthResultsPort? = nil, vault: (@Sendable (String) -> VaultPort)? = nil) -> PatientController {
        let box = t.box
        var s = PatientServices(
            openVault: vault ?? { box.vaultFor($0) }, ledger: MemoryLedger(), trials: FixtureTrials(box: t.packs, bundle: t.bundle), judge: t.judge,
            device: NoModel(), relay: t.relay, reports: NoReports(), config: t.config, data: TestData(), clock: FixedClock(),
            notifications: t.notifications, preferences: t.prefs, random: { 0.5 }, healthResults: health)
        s.portal = portal
        s.resultsPortal = portal
        return PatientController(services: s)
    }

    func started(_ user: SessionUser, _ portal: FakePortal, health: HealthResultsPort? = nil) async -> PatientController {
        let c = controller(portal, health: health)
        c.start(); c.bindSession(user)
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { await t.settle() }
        return c
    }

    /// Every vault the test wrote, decoded.
    func saved() async -> [PatientState] {
        var out: [PatientState] = []
        for v in t.box.vaults.values { out.append(PatientJSON.decode(await v.get(PATIENT_KEY))) }
        return out
    }

    @Test func aDemoReadsTheSyntheticTestPortalOnTheDevice() async {
        let portal = FakePortal()
        let c = await started(SessionUser(uid: "demo", anonymous: true), portal)
        let flow = PortalConnect(patient: c)
        #expect(await flow.connect() != nil)
        #expect(flow.status == .inBrowser)
        await flow.returned(goodRedirect)
        guard case .done(let s) = flow.status else { Issue.record("not done: \(flow.status)"); return }
        #expect(s.facts > 10)
        #expect(c.state.sources.last?.kind == .PORTAL && c.state.sources.last?.label == "Test portal")
    }

    @Test func aDemoNeverReachesARealPortal() async {
        let portal = FakePortal(synthetic: false)
        let c = await started(SessionUser(uid: "demo", anonymous: true), portal)
        let flow = PortalConnect(patient: c)
        #expect(await flow.connect() == nil)
        #expect(flow.status == .failed(.DEMO_ONLY))
        #expect(portal.begins == 0)
        #expect(await c.connectResultsPortal() == nil)
    }

    @Test func aForeignRedirectIsIgnoredAndAClosedSignInIsCancelled() async {
        let portal = FakePortal()
        let c = await started(SessionUser(uid: "acct", anonymous: false), portal)
        let flow = PortalConnect(patient: c)
        _ = await flow.connect()
        await flow.returned(URL(string: "app.inclusion://portal/callback?code=c&state=forged")!)
        #expect(flow.status == .inBrowser && portal.completes == 0)
        await flow.returned(nil)
        #expect(flow.status == .failed(.CANCELLED) && portal.cancels > 0)
    }

    @Test func aRecordsSignInStartedInOneWorkspaceNeverLandsInAnother() async {
        let portal = FakePortal()
        let c = await started(SessionUser(uid: "acct", anonymous: false), portal)
        let flow = PortalConnect(patient: c)
        _ = await flow.connect()
        #expect(await c.addProfile("Ana"))
        #expect(flow.status == .idle, "the other workspace's sign-in is not shown")
        await flow.returned(goodRedirect)
        await t.settle()
        #expect(portal.completes == 0, "no token was fetched")
        #expect(c.state.sources.isEmpty)
        let states = await saved()
        #expect(states.allSatisfy { !$0.sources.contains { $0.kind == .PORTAL } })
    }

    @Test func aResultsSignInStartedInOneWorkspaceNeverLandsInAnother() async {
        let portal = FakePortal()
        let c = await started(SessionUser(uid: "acct", anonymous: false), portal)
        #expect(await c.connectResultsPortal() != nil)
        #expect(await c.addProfile("Ana"))
        let r = await c.completeResultsPortal(goodRedirect)
        await t.settle()
        #expect(r == .dropped || r == .failed)
        #expect(portal.completes == 0, "no token was fetched")
        #expect(c.results.deliveries.isEmpty && c.results.portal == nil)
        let states = await saved()
        #expect(states.allSatisfy { $0.results?.portal == nil && ($0.results?.deliveries.isEmpty ?? true) })
    }

    @Test func theResultsPortalKeepsItsRefreshSessionAndReconnectsWhenItEnds() async {
        let portal = FakePortal()
        let c = await started(SessionUser(uid: "acct", anonymous: false), portal)
        #expect(c.resultsPortalAvailable && !c.resultsPortalConnected)
        _ = await c.connectResultsPortal()
        guard case .new = await c.completeResultsPortal(goodRedirect) else { Issue.record("no delivery"); return }
        #expect(c.results.portal?["refresh"]?.stringValue == "r1")
        #expect(c.results.deliveries.first?.source == .PORTAL)
        await t.settle()
        let states = await saved()
        #expect(states.contains { $0.results?.portal?["refresh"]?.stringValue == "r1" }, "sealed in the vault")
        // A later check re-pulls with the session; a rotated refresh token replaces the old one.
        portal.pullResult = PortalPull(resources: [], session: ["iss": "https://portal.example/r4", "token": "https://portal.example/token", "patient": "p1", "refresh": "r2"])
        #expect(await c.checkResults() == .nothingNew(backfill: 0))
        #expect(portal.pulls == 1 && c.results.portal?["refresh"]?.stringValue == "r2")
        portal.pullResult = nil
        #expect(await c.checkResults() == .reconnect)
    }

    // MARK: HealthKit background delivery

    @Test func noticesAreThrottled() {
        #expect(healthNoticeDue(last: nil, nowIso: "2026-11-15T10:00:00Z"))
        #expect(!healthNoticeDue(last: "2026-11-15T07:00:00Z", nowIso: "2026-11-15T10:00:00Z"))
        #expect(healthNoticeDue(last: "2026-11-15T04:00:00Z", nowIso: "2026-11-15T10:00:00Z"))
        #expect(healthNoticeDue(last: "2026-11-16T04:00:00Z", nowIso: "2026-11-15T10:00:00Z"), "a clock set back does not silence it")
    }

    @Test func backgroundDeliveryIsOnForAnAccountAndOffForADemo() async {
        let health = FakeHealthWake()
        let a = await started(SessionUser(uid: "acct", anonymous: false), FakePortal(), health: health)
        await a.syncHealthBackground()
        #expect(health.background == [true] && t.prefs.bool(HEALTH_BACKGROUND_PREF) == true)
        #expect(await a.healthResultsChanged() == .checked(.nothingNew(backfill: 0)))
        #expect(a.results.healthAnchor == "a1", "the anchor advances in the vault")
        a.bindSession(SessionUser(uid: "demo", anonymous: true))
        for _ in 0..<100 where !a.ready { await t.settle() }
        await a.syncHealthBackground()
        #expect(health.background == [true, false] && t.prefs.bool(HEALTH_BACKGROUND_PREF) == nil)
        #expect(await a.healthResultsChanged() == .skipped, "never in a demo")
    }

    @Test func aLockedVaultReadsNothingAndPostsOneQuietNotice() async {
        let health = FakeHealthWake()
        t.prefs.set(HEALTH_BACKGROUND_PREF, true)
        let vault = LockableVault()
        let c = controller(FakePortal(), health: health, vault: { _ in vault })
        c.start(); c.bindSession(SessionUser(uid: "acct", anonymous: false))
        #expect(await c.healthResultsChanged() == .noticed)
        #expect(await c.healthResultsChanged() == .skipped, "at most one notice per few hours")
        #expect(t.notifications.quiet.count == 1)
        let writes = await vault.writes
        #expect(!c.ready && writes == 0)
    }
}
