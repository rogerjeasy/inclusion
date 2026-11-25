// Visit Loop on iOS: the shared conformance vectors (agenda ranking, proactive Door Check trigger)
// and the whole loop on the controller with the synthetic After-Visit Summary.
import Foundation
@testable import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

private func suite(_ name: String) -> [JSONValue] { RecordsJSON.parse(Files.text("visits/\(name)"))!["cases"]!.arrayValue! }
private func str(_ j: JSONValue?, _ k: String) -> String { j?[k]?.stringValue ?? "" }
private func strings(_ j: JSONValue?, _ k: String) -> [String] { (j?[k]?.arrayValue ?? []).compactMap(\.stringValue) }

@Suite struct VisitLoopConformanceTests {
    @Test func agendaRankingMatchesTheSharedVectors() {
        for c in suite("agenda-ranking.json") {
            let i = c["input"]!
            let impacts = (i["impacts"]?.arrayValue ?? []).map { FactImpact(fact: str($0, "fact"), settles: Int($0["settles"]?.finiteNumber ?? 0), score: $0["score"]?.finiteNumber ?? 0, trials: strings($0, "trials")) }
            let calendar = (i["calendar"]?.arrayValue ?? []).map { CalendarEntry(nctId: str($0, "nctId"), date: str($0, "date"), criteria: strings($0, "criteria"), groupOnDate: MatchGroup(rawValue: str($0, "groupOnDate"))!) }
            let near = (i["nearMisses"]?.arrayValue ?? []).map { NearMiss(nctId: str($0, "nctId"), criterion: str($0, "criterion"), reason: NearMissReason(rawValue: str($0, "reason"))!, facts: strings($0, "facts")) }
            let alerts = (i["alerts"]?.arrayValue ?? []).map { a in
                DoorAlert(therapyClass: str(a, "therapyClass"), drug: str(a, "drug"),
                          closes: (a["closes"]?.arrayValue ?? []).map { DoorAlertTrial(nctId: str($0, "nctId"), title: str($0, "title"), distanceKm: $0["distanceKm"]?.finiteNumber) },
                          before: Int(a["before"]?.finiteNumber ?? 0), createdAt: str(a, "createdAt"), expiresOn: str(a, "expiresOn"))
            }
            let extra = (i["extra"]?.arrayValue ?? []).compactMap(VisitLoopJSON.contribution(of:))
            let open = (i["openQuestions"]?.arrayValue ?? []).map { (str($0, "fact"), Int($0["openIn"]?.finiteNumber ?? 0)) }
            let got = JSONValue.array(buildAgenda(impacts: impacts, calendar: calendar, nearMisses: near, alerts: alerts, today: str(i, "today"), extra: extra, openQuestions: open).map { VisitLoopJSON.contribution($0) })
            #expect(got == c["expect"]!, "\(str(c, "id"))")
        }
    }

    @Test func proactiveDoorCheckTriggerMatchesTheSharedVectors() {
        let drugs = TestData().drugs
        for c in suite("proactive-door-check.json") {
            let i = c["input"]!
            let meds = (i["meds"]?.arrayValue ?? []).map { MedicationMention(text: str($0, "text"), status: str($0, "status")) }
            let checks = proactiveDoorChecks(meds, alerted: strings(i, "alerted"), drugs: drugs)
            let distances: [String: Double?] = (i["distances"]?.objectValue ?? [:]).mapValues { $0.finiteNumber }
            let alerts = checks.compactMap { ch -> DoorAlert? in
                let closes = strings(i["closesByClass"], ch.therapyClass).map { DoorCheckItem(nctId: $0, title: $0, spans: []) }
                return doorAlert(DoorCheckSummary(label: ch.drug, therapyClass: ch.therapyClass, closes: closes, opens: [], shifts: 0, before: 0),
                                 drug: ch.drug, distances: distances, today: str(i, "today"), at: "AT", startOn: i["startOn"]?.stringValue)
            }
            let got: JSONValue = .object([
                "checks": .array(checks.map { .object(["drug": .string($0.drug), "therapyClass": .string($0.therapyClass)]) }),
                "alerts": .array(alerts.map { a in .object([
                    "therapyClass": .string(a.therapyClass), "drug": .string(a.drug), "expiresOn": .string(a.expiresOn),
                    "closes": .array(a.closes.map { .object(["nctId": .string($0.nctId), "title": .string($0.title), "distanceKm": $0.distanceKm.map(JSONValue.number) ?? .null]) }),
                    "nearestKm": nearestClosingKm(a).map(JSONValue.number) ?? .null,
                ]) }),
            ])
            #expect(got == c["expect"]!, "\(str(c, "id"))")
        }
    }

    @Test func drugExplainerPromptMatchesTheSharedVectors() {
        let drugs = TestData().drugs
        for c in suite("drug-explainer.json") {
            let i = c["input"]!
            let got: JSONValue = PublicDrugPrompt.make(drug: str(i, "drug"), language: str(i, "language"), table: drugs).map {
                .object(["drug": .string($0.drug), "therapyClass": .string($0.therapyClass), "text": .string($0.text)])
            } ?? .null
            #expect(got == c["expect"]!, "\(str(c, "id"))")
        }
    }

    @Test func agendaPolishingMatchesTheSharedVectors() {
        for c in suite("agenda-polish.json") {
            let i = c["input"]!
            let lines = (i["lines"]?.arrayValue ?? []).map { AgendaLine(id: str($0, "id"), text: str($0, "text"), keep: strings($0, "keep")) }
            let got: JSONValue = .object([
                "prompt": polishPrompt(lines, language: str(i, "language")).map(JSONValue.string) ?? .null,
                "accepted": .object(validatePolish(lines, i["reply"]).mapValues(JSONValue.string)),
            ])
            #expect(got == c["expect"]!, "\(str(c, "id"))")
        }
    }

    @Test func visitsValidateSortRemindOnceAndRoundTrip() throws {
        var s = try addVisit(VisitLoopState(), VisitInput(date: "2026-12-10", clinician: " Dr.  Patel "), id: "b", at: "t").get()
        s = try addVisit(s, VisitInput(date: "2026-11-20", time: "09:30"), id: "a", at: "t").get()
        #expect(s.visits.map(\.id) == ["a", "b"])
        #expect(s.visits[1].clinician == "Dr. Patel")
        #expect(throws: VisitError.DATE_INVALID) { try addVisit(s, VisitInput(date: "2026-02-30"), id: "c", at: "t").get() }
        #expect(throws: VisitError.TIME_INVALID) { try addVisit(s, VisitInput(date: "2026-12-01", time: "25:00"), id: "c", at: "t").get() }
        #expect(dueVisitReminders(s, today: "2026-11-20", hour: 6).isEmpty)
        #expect(dueVisitReminders(s, today: "2026-11-20", hour: 7).map(\.id) == ["a"])
        #expect(VisitLoopJSON.decode(VisitLoopJSON.encode(s)) == s)
        #expect(addIsoDays("2026-12-28", 14) == "2027-01-11")
    }
}

@MainActor
struct VisitLoopControllerTests {
    let box = VaultBox()
    let bundle = BundleBox()
    let relay = FakeRelay()
    let notifications = FakeNotifications()

    private func program(_ id: String, _ title: String, _ rule: String) -> CriteriaProgram {
        let json = """
        {"nctId":"\(id)","schemaVersion":"facts-onc-1","programVersion":"criteria-program-1","compilerVersion":"t","sourceHash":"h","scope":["BREAST"],"phase":["PHASE2"],
         "lastUpdated":"2026-10-01","title":"\(title)","plainSummary":"Synthetic.","sites":[{"facility":"Synthetic Cancer Center","city":"Columbus","state":"OH","country":"United States","lat":39.96,"lon":-83.0,"status":"RECRUITING"}],
         "hard":[{"id":"h1","kind":"INCLUSION","span":"Breast cancer","op":"eq","fact":"primary_cancer","value":"BREAST"},\(rule)],"soft":[],"burden":[],"review":{"status":"AUTO"}}
        """
        return try! JSONDecoder().decode(CriteriaProgram.self, from: Data(json.utf8))
    }

    @Test func theWholeLoopPlaysInTheDemoWithTheSyntheticSummary() async throws {
        bundle.programs = [
            program("NCT93000001", "Heart-function study", #"{"id":"h2","kind":"INCLUSION","span":"LVEF at least 50%","op":"gte","fact":"lvef_percent","value":50}"#),
            // Rosa has had two metastatic lines: a new one (capecitabine) closes this door.
            program("NCT93000002", "Study for up to two prior lines", #"{"id":"l1","kind":"INCLUSION","span":"No more than two prior lines","op":"lte","fact":"prior_lines_metastatic","value":2}"#),
        ]
        let box = self.box
        let c = PatientController(services: PatientServices(
            openVault: { uid in box.vaultFor(uid) }, ledger: MemoryLedger(), trials: FixtureTrials(bundle: bundle), judge: FakeJudge(), device: NoModel(),
            relay: relay, reports: NoReports(), config: FakeConfig(), data: TestData(), clock: FixedClock(), medical: nil, telemetry: nil, pressure: nil,
            notifications: notifications, push: nil, preferences: MemoryPrefs(), copy: NotificationCopy(quiet: "q", reminder: "soon"), random: { 0.5 }))
        c.start(); c.bindSession(SessionUser(uid: "demo", anonymous: true))
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { await Task.yield(); try? await Task.sleep(nanoseconds: 20_000_000) }
        c.loadSample("rosa"); c.confirmAllFacts()
        let loop = VisitLoopController(patient: c, hour: { 9 })
        #expect(loop.agenda.contains { $0.id == "unknown:lvef_percent" })

        await loop.addSampleVisit()
        #expect(loop.next?.date == "2026-11-15")
        #expect(notifications.scheduled.count == 1 && notifications.scheduled[0].body == "soon", "a quiet morning reminder")
        #expect(loop.takeDueReminders().count == 1)
        #expect(loop.takeDueReminders().isEmpty)

        if case .success = await loop.readText("my own notes", title: "AVS") { Issue.record("a demo reads only its synthetic summary") }
        let r = try await loop.readText(SampleAfterVisits.texts["rosa"]!, title: "AVS", visitId: loop.next?.id).get()
        let lvef = try #require(r.reading.answers.first { $0.candidate.id == "lvef_percent" })
        let cape = try #require(r.reading.medications.first { $0.drug == "capecitabine" })
        let out = await loop.save(r, SummaryChoice(answers: [lvef.candidate], medications: [PlannedMedication(drug: cape.drug, therapyClass: cape.therapyClass, status: cape.status.rawValue, quote: cape.quote)],
                                                    procedures: [], nextVisit: r.reading.nextVisit?.date), label: "AVS")
        #expect(out.rescreened >= 1)
        #expect(out.nowPossible == 1)
        #expect(out.alerts.first?.closes.map(\.nctId) == ["NCT93000002"])
        #expect(out.alerts.first?.expiresOn == "2026-11-29")
        // "Open Door Check" on the alert: Door Check for capecitabine shows the same closing door.
        let door = try #require(c.doorCheck(alert: out.alerts[0]))
        #expect(door.closes.map(\.nctId) == out.alerts[0].closes.map(\.nctId))
        #expect(door.label == "capecitabine" || door.therapyClass == "ANTIMETABOLITE")
        #expect(loop.agenda.first?.id == "door:alert:ANTIMETABOLITE")
        #expect(!loop.agenda.contains { $0.id == "unknown:lvef_percent" })
        #expect(loop.upcoming.contains { $0.date == "2026-12-15" })
        _ = try await loop.shareAgenda(loop.next)
        let agenda = relay.shared.last?["agenda"]?.arrayValue ?? []
        #expect(agenda.contains { $0["id"]?.stringValue == "door:alert:ANTIMETABOLITE" } && agenda.allSatisfy { $0["sourceRef"] == nil })
    }

    private func controller(device: DeviceModelPort, explainer: ExplainerPort, uid: String, anonymous: Bool) async -> PatientController {
        let box = self.box
        let c = PatientController(services: PatientServices(
            openVault: { uid in box.vaultFor(uid) }, ledger: MemoryLedger(), trials: FixtureTrials(bundle: bundle), judge: FakeJudge(), device: device,
            relay: relay, reports: NoReports(), config: FakeConfig(), data: TestData(), clock: FixedClock(), preferences: MemoryPrefs(), explainer: explainer))
        c.start(); c.bindSession(SessionUser(uid: uid, anonymous: anonymous))
        for _ in 0..<100 where !c.ready { await Task.yield(); try? await Task.sleep(nanoseconds: 20_000_000) }
        return c
    }

    @Test func theDrugExplainerAsksWithThePublicNameOnlyAndNeverTheCloudInADemo() async {
        let explainer = DrugExplainerSpy()
        let demo = VisitLoopController(patient: await controller(device: NoModel(), explainer: explainer, uid: "demo", anonymous: true), hour: { 9 })
        #expect(await demo.explainDrug("capecitabine", language: "en") == .glossary(therapyClass: "ANTIMETABOLITE"))
        #expect(explainer.asked.map(\.1) == [false], "a demo never asks the cloud")
        #expect(explainer.asked.first?.0.contains("the medicine capecitabine") == true)
        #expect(await demo.explainDrug("capecitabine 1000 mg/m2", language: "en") == .glossary(therapyClass: nil), "free text builds no prompt")
        #expect(explainer.asked.count == 1)
        let account = VisitLoopController(patient: await controller(device: NoModel(), explainer: explainer, uid: "u1", anonymous: false), hour: { 9 })
        #expect(await account.explainDrug("capecitabine", language: "en") == .model(text: "Capecitabine is a chemotherapy pill.", source: .IN_CLOUD))
    }

    @Test func agendaPolishingRunsOnTheDeviceAndKeepsOnlyFaithfulRewrites() async {
        let lines = [AgendaLine(id: "unknown:lvef_percent", text: "Ask for your LVEF result. It decides 7 trials.", keep: ["LVEF"])]
        let none = VisitLoopController(patient: await controller(device: NoModel(), explainer: NoExplainer(), uid: "u1", anonymous: false), hour: { 9 })
        #expect(await none.polishAgenda(lines, language: "en") == .unavailable)
        let device = FakeDevice()
        device.readings[.agendaPolish] = ["items": [["id": "unknown:lvef_percent", "text": "Could you share my LVEF result? It decides 7 trials."]]]
        let loop = VisitLoopController(patient: await controller(device: device, explainer: NoExplainer(), uid: "u2", anonymous: false), hour: { 9 })
        #expect(await loop.polishAgenda(lines, language: "en") == .polished(["unknown:lvef_percent": "Could you share my LVEF result? It decides 7 trials."]))
        #expect(device.calls == [.agendaPolish], "only the on-device task runs")
        #expect(await loop.polishAgenda(lines, language: "pt") == .polished([:]))
        #expect(device.calls.count == 1)
    }
}

final class DrugExplainerSpy: ExplainerPort, @unchecked Sendable {
    var asked: [(String, Bool)] = []
    func explain(_ prompt: PublicTestPrompt, allowCloud: Bool) async -> Explanation? { nil }
    func explain(_ prompt: PublicDrugPrompt, allowCloud: Bool) async -> Explanation? {
        asked.append((prompt.text, allowCloud))
        return allowCloud ? Explanation(text: "Capecitabine is a chemotherapy pill.", source: .IN_CLOUD) : nil
    }
}

@Suite struct AgendaFeedsTests {
    @Test func rosasFeverRedFlagReachesTheAgenda() throws {
        let raw = try JSONDecoder().decode(JSONValue.self, from: Data(Files.text("records/triage-program-1.json").utf8))
        let program = try #require(TriageProgram.parse(raw))
        var state = PatientState()
        state.pulse = PulseJSON.encode(samplePulse("rosa", today: "2026-11-21", program: program))
        let items = dailyPulseAgenda(AgendaContext(state: state, insights: nil, today: "2026-11-21"))
        #expect(items.contains { $0.kind == .symptom && $0.urgency == 3 })
    }

    @Test func noCheckInsAddNothing() {
        #expect(dailyPulseAgenda(AgendaContext(state: PatientState(), insights: nil, today: "2026-11-21")).isEmpty)
    }
}
