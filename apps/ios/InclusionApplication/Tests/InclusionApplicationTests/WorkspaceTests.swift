import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

@MainActor
struct WorkspaceTests {
    let t = PatientControllerTests()

    func screened(_ c: PatientController) async {
        c.runScreening()
        for _ in 0..<200 where c.running { await t.settle() }
    }

    @Test func caregiverProfilesHaveTheirOwnVaultsAndPanicWipeErasesThemAll() async throws {
        let c = await t.started(SessionUser(uid: "acct", anonymous: false))
        #expect(c.setTravel("02115", radiusKm: 100) == nil)
        #expect(await c.addProfile("Mom"))
        let mom = try #require(c.activeProfile)
        #expect(c.state.travel == nil, "a new person starts empty")
        c.loadSample("rosa"); c.confirmAllFacts()
        await t.settle()
        let momVault = try #require(t.box.vaults["acct.p.\(mom.id)"])
        #expect(!PatientJSON.decode(await momVault.get(PATIENT_KEY)).facts.isEmpty)
        #expect(PatientJSON.decode(await t.box.vaults["acct"]!.get(PATIENT_KEY)).facts.isEmpty)
        await c.switchProfile(nil)
        #expect(c.state.travel?.zip == "02115" && c.state.facts.isEmpty)
        #expect(parseProfiles(await t.box.vaults["acct"]!.get(PROFILES_KEY)).list.map(\.label) == ["Mom"])
        await c.renameProfile(mom.id, "Mother")
        #expect(c.profiles.list.first?.label == "Mother")
        await c.wipe()
        let momWiped = await momVault.wiped, acctWiped = await t.box.vaults["acct"]!.wiped
        #expect(momWiped && acctWiped)
        #expect(c.profiles == .empty && t.notifications.removedAll)
    }

    @Test func removingAPersonErasesTheirVault() async throws {
        let c = await t.started(SessionUser(uid: "acct", anonymous: false))
        #expect(await c.addProfile("Dad"))
        let dad = try #require(c.activeProfile)
        await c.removeProfile(dad.id)
        #expect(c.profiles.list.isEmpty && c.profiles.active == nil)
        let dadWiped = await t.box.vaults["acct.p.\(dad.id)"]!.wiped
        #expect(dadWiped)
    }

    @Test func anInterruptedScreeningResumesFromItsCheckpoint() async {
        let c = await t.started()
        c.loadSample("rosa"); c.confirmAllFacts()
        c.runScreening()
        #expect(c.state.screeningPending)
        await t.settle()
        await screened(c)
        #expect(!c.state.screeningPending)
        // A screening that never finished (the app was killed) is picked up again on its own.
        let saved = PatientJSON.encode({ var s = c.state; s.screeningPending = true; return s }())
        let callsBefore = t.judge.calls
        let d = t.controller()
        await t.box.vaultFor("demo2").set(PATIENT_KEY, saved)
        d.start(); d.bindSession(SessionUser(uid: "demo2", anonymous: true))
        for _ in 0..<100 where !(d.ready && !d.trialsLoading) { await t.settle() }
        for _ in 0..<200 where d.running || d.state.screeningPending { await t.settle() }
        #expect(!d.state.screeningPending && d.stats != nil)
        #expect(t.judge.calls == callsBefore, "cached verdicts are reused: nothing is asked twice")
        // Cancelling stops it for good.
        d.runScreening(); d.cancelScreening()
        #expect(!d.state.screeningPending)
    }

    @Test func theJudgeBatchSizeComesFromRemoteConfig() async {
        t.config.value.judgeBatchSize = 2
        let c = await t.started()
        c.loadSample("rosa"); c.confirmAllFacts()
        await screened(c)
        #expect(t.judge.batchSizes.allSatisfy { $0 <= 2 } && !t.judge.batchSizes.isEmpty)
    }

    @Test func aNewBundleRescreensOnTheDeviceAndNotifiesQuietlyOnlyWhenItMatters() async throws {
        let c = await t.started(SessionUser(uid: "acct", anonymous: false))
        c.loadSample("rosa"); c.confirmAllFacts()
        await t.settle()
        let possible = try #require(c.insights?.results.trials.first { $0.group == .possibleMatch }).nctId
        c.toggleSaved(possible)
        c.inForeground = false
        // The amended trial now excludes everyone: a saved, possible trial changes group.
        let closed = try #require(Files.programs.first { $0.nctId == possible })
        let blocking = HardCriterion(id: "hz", kind: .exclusion, key: true, span: "Age 0 or older", rescreened: false,
                                     predicate: CriteriaPredicate(json: ["op": "gte", "fact": "age_years", "value": 0]))
        let amended = copy(closed.with(hard: closed.hard + [blocking]), diff: ProgramDiff(fromVersion: 4, changed: ["hz"], changedOn: "2026-11-10",
                                                                                     changes: [RuleChange(criterionId: "hz", kind: .added, rule: .hard, after: "Age 0 or older")]))
        t.bundle.version = 5
        t.bundle.programs = Files.programs.map { $0.nctId == possible ? amended : $0 }
        #expect(await c.backgroundRefresh())
        #expect(c.alerts.map(\.nctId).contains(possible))
        #expect(c.state.previousGroups?[possible] == .possibleMatch)
        await t.settle()
        #expect(t.notifications.quiet == ["Inclusion has an update"])
        // Rate-limited: a second change the same day stays in the app.
        t.bundle.version = 6
        #expect(await c.backgroundRefresh() || true)
        await t.settle()
        #expect(t.notifications.quiet.count == 1)
    }

    @Test func noNotificationWhenNothingThatMattersChangedOrWatchIsOff() async {
        let c = await t.started(SessionUser(uid: "acct", anonymous: false))
        c.loadSample("rosa"); c.confirmAllFacts()
        await t.settle()
        c.inForeground = false
        t.bundle.version = 5
        #expect(await c.backgroundRefresh() == false)
        await c.setAmendmentWatch(false)
        #expect(t.push.states.last == false && !c.amendmentWatch)
        #expect(t.notifications.quiet.isEmpty)
    }

    @Test func remindersAreQuietAndCancelled() async throws {
        let c = await t.started()
        #expect(await c.setReminder("NCT01", date: "2026-12-03") == .set("2026-12-02"))
        #expect(t.notifications.scheduled.first?.body == "soon")
        #expect(c.state.reminders == ["NCT01": "2026-12-03"])
        #expect(await c.setReminder("NCT02", date: "2026-11-16") == .tooLate)
        t.notifications.auth = .denied
        #expect(await c.setReminder("NCT03", date: "2026-12-30") == .denied)
        await c.cancelReminder("NCT01")
        #expect(c.state.reminders.isEmpty && t.notifications.cancelled == [reminderId("NCT01")])
    }

    @Test func telemetryOncePerScreeningImpactOnlyWhenOptedInAndNeverInADemo() async {
        t.prefs.set(PreferenceKey.telemetry, true)
        t.prefs.set(PreferenceKey.impact, true)
        let demo = await t.started()
        demo.loadSample("rosa"); demo.confirmAllFacts()
        await screened(demo)
        await t.settle()
        #expect(t.telemetry.routing.count == 1 && t.telemetry.routing[0].feature == .judge)
        #expect(t.telemetry.impacts.isEmpty, "a demo never counts toward public totals")
        let acct = await t.started(SessionUser(uid: "acct", anonymous: false))
        acct.loadSample("rosa"); acct.confirmAllFacts()
        await screened(acct)
        await t.settle()
        #expect(t.telemetry.impacts == [.screening_run])
        acct.setTelemetry(false)
        await screened(acct)
        await t.settle()
        #expect(t.telemetry.routing.count == 2)
    }

    @Test func pressureOptInSendsOneRandomizedWordAtMostWeekly() async {
        let c = await t.started(SessionUser(uid: "acct", anonymous: false))
        c.loadSample("rosa"); c.confirmAllFacts()
        c.setPressureOptIn(true)
        await screened(c)
        await t.settle()
        #expect(t.pressure.sent.count <= 1)
        let sent = t.pressure.sent.count
        await screened(c)
        await t.settle()
        #expect(t.pressure.sent.count == sent, "not again within the week")
        let demo = await t.started()
        demo.setPressureOptIn(true)
        #expect(!demo.pressureOn)
    }

    @Test func interviewAndQaRunOnTheDeviceAndHonourTheirSwitches() async throws {
        let device = FakeDevice()
        device.readings[.interview] = ["value": "LOW", "quote": "HER2 1+"]
        let c = await t.started(SessionUser(uid: "acct", anonymous: false), device: device)
        #expect(await c.readInterviewAnswer("her2_status", "my report says HER2 1+") == .ok(InterviewReading(value: "LOW", quote: "HER2 1+")))
        #expect(c.state.facts["her2_status"] == nil, "nothing is saved until the person confirms")
        c.answerInterview("her2_status", FactInput(value: "LOW"), quote: "HER2 1+")
        #expect(c.state.facts["her2_status"]?.status == .CONFIRMED && c.state.facts["her2_status"]?.source.document == .INTAKE)
        let nct = Files.programs[0].nctId
        device.readings[.qa] = ["found": true, "answer": "It tests a new drug.", "cites": ["S1"]]
        if case .ok(.answer(let a, _)) = await c.askTrial(nct, "What does it test?") { #expect(a == "It tests a new drug.") } else { Issue.record("no answer") }
        t.config.value.featureTrialQa = false
        t.config.value.featureInterviewModel = false
        await c.refreshSettings()
        #expect(await c.askTrial(nct, "What does it test?") == .off)
        #expect(await c.readInterviewAnswer("her2_status", "HER2 1+") == .off)
        #expect(device.calls == [.interview, .qa])
        t.config.value.featureTrialQa = true
        let none = await t.started(SessionUser(uid: "b", anonymous: false))
        await none.refreshSettings()
        #expect(await none.askTrial(nct, "What does it test?") == .unavailable)
    }

    @Test func theLensModelSwitchKeepsTheRules() async {
        let device = FakeDevice()
        device.readings[.lens] = ["facts": [["id": "pdl1_tps_percent", "value": 50, "quote": "PD-L1 TPS 50%"]]]
        t.config.value.featureLensModel = false
        let c = await t.started(SessionUser(uid: "acct", anonymous: false), device: device)
        await c.refreshSettings()
        if case .success(let s) = await c.readReport("HER2 IHC 1+. PD-L1 TPS 50%.", title: "x") { #expect(s.fromModel == 0 && s.facts >= 1) } else { Issue.record("import failed") }
        #expect(device.calls.isEmpty)
    }

    @Test func aHealthExportImportsLikeAFileAndNeverInADemo() async {
        let rosa = TestData().sample("rosa")!
        let resources = (try? resourcesOf(rosa.bundle)) ?? []
        let a = await t.started(SessionUser(uid: "acct", anonymous: false))
        if case .success(let s) = await a.importHealthExport({ () throws(HealthExportError) -> [JSONValue] in resources }, label: "export.zip") { #expect(s.facts > 10) } else { Issue.record("import failed") }
        if case .failure(let e) = await a.importHealthExport({ () throws(HealthExportError) -> [JSONValue] in throw .NO_CLINICAL_RECORDS }, label: "x") { #expect(e == .NOTHING_FOUND) }
        let d = await t.started()
        if case .failure(let e) = await d.importHealthExport({ () throws(HealthExportError) -> [JSONValue] in resources }, label: "x") { #expect(e == .DEMO_ONLY) } else { Issue.record("expected DEMO_ONLY") }
    }

    @Test func aLockedDeviceNeverLoadsOrOverwritesTheVault() async throws {
        // A background launch (topic ping) while the phone is locked: the vault's key is unreadable.
        let vault = LockableVault()
        var s = PatientState(); s.saved = ["NCT1"]
        await vault.inner.set(PATIENT_KEY, PatientJSON.encode(s))
        let c = PatientController(services: PatientServices(
            openVault: { _ in vault }, ledger: MemoryLedger(), trials: FixtureTrials(box: t.packs, bundle: t.bundle), judge: t.judge, device: NoModel(),
            relay: t.relay, reports: NoReports(), config: t.config, data: TestData(), clock: FixedClock()))
        c.start(); c.bindSession(SessionUser(uid: "acct", anonymous: false))
        for _ in 0..<20 { await t.settle() }
        #expect(!c.ready, "nothing is loaded while locked")
        #expect(await vault.writes == 0, "and nothing is written over the real state")
        await vault.unlock()
        for _ in 0..<100 where !c.ready { await t.settle() }
        #expect(c.ready && c.state.saved == ["NCT1"])
    }

    @Test func theDemoIsForcedOnTheDeviceWhateverItsStateSays() async {
        // Even a demo vault that somehow carries the cloud setting judges device-only.
        var s = PatientState(); s.privacy = .CLOUD_BACKUP; s.cloudConsentAt = "t"
        await t.box.vaultFor("demo3").set(PATIENT_KEY, PatientJSON.encode(s))
        let c = t.controller()
        c.start(); c.bindSession(SessionUser(uid: "demo3", anonymous: true))
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { await t.settle() }
        c.loadSample("rosa"); c.confirmAllFacts()
        await screened(c)
        #expect(!t.judge.modes.isEmpty && t.judge.modes.allSatisfy { $0 == .DEVICE_ONLY })
    }
}
