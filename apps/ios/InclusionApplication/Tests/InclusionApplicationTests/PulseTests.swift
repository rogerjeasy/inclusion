// Daily Pulse on iOS: on-device reading with the quote check, deterministic triage, the clinic
// number, the reminder, the demo history and the ECOG proposal.
import Foundation
import InclusionDomain
import InclusionRecords
import Testing
@testable import InclusionApplication

final class DailyNotifications: NotificationsPort, @unchecked Sendable {
    var daily: [(String, Int, Int, String)] = []
    var cancelled: [String] = []
    func authorization() async -> NotificationAuth { .allowed }
    func requestAuthorization(provisional: Bool) async -> NotificationAuth { .allowed }
    func schedule(_ r: LocalReminder) async -> Bool { true }
    func cancel(_ ids: [String]) async { cancelled += ids }
    func removeAll() async {}
    func postQuietUpdate(_ body: String) async {}
    func scheduleDaily(id: String, hour: Int, minute: Int, body: String) async -> Bool { daily.append((id, hour, minute, body)); return true }
}

struct PulseClock: Clock { func nowIso() -> String { "2026-11-21T18:00:00Z" }; func today() -> String { "2026-11-21" } }

@MainActor
struct PulseTests {
    let box = VaultBox()
    let rosa = "mouth sores, can't eat much, felt hot last night 38.4"
    static let program: TriageProgram = {
        let raw = try! JSONDecoder().decode(JSONValue.self, from: Data(Files.text("records/triage-program-1.json").utf8))
        return TriageProgram.parse(raw)!
    }()

    func pair(device: DeviceModelPort, user: SessionUser, notifications: NotificationsPort? = nil) async -> (PatientController, PulseController) {
        let box = self.box
        let c = PatientController(services: PatientServices(
            openVault: { uid in box.vaultFor(uid) }, ledger: MemoryLedger(), trials: FixtureTrials(), judge: FakeJudge(), device: device,
            relay: FakeRelay(), reports: NoReports(), config: FakeConfig(), data: TestData(), clock: PulseClock()))
        c.start(); c.bindSession(user)
        for _ in 0..<100 where !(c.ready && !c.trialsLoading) { for _ in 0..<50 { await Task.yield() }; try? await Task.sleep(nanoseconds: 20_000_000) }
        return (c, PulseController(patient: c, device: device, clock: PulseClock(), notifications: notifications, shipped: Self.program, reminderBody: "Time for your daily check-in."))
    }

    @Test func wordsAreReadOnTheDeviceQuoteCheckedAndAFeverIsRed() async throws {
        let device = FakeDevice()
        device.readings[.pulse] = ["items": [
            ["symptom": "mouth_sores", "attribute": "severity", "value": 2, "quote": "mouth sores"],
            ["symptom": "fatigue", "attribute": "severity", "value": 3, "quote": "exhausted"],
        ]]
        let (c, pulse) = await pair(device: device, user: SessionUser(uid: "u1", anonymous: false))
        let reading = try #require(await pulse.readText(rosa))
        #expect(device.calls == [.pulse])
        #expect(reading.items.map(\.symptom) == ["mouth_sores"])
        #expect(reading.rejected == 1)
        #expect(reading.temperature?.celsius == 38.4)
        let r = pulse.save(CheckInDraft(ratings: [:], temperatureC: reading.temperature?.celsius, note: rosa, items: reading.items))
        #expect(r.level == .RED)
        #expect(r.fired.map(\.id) == ["fever", "mouth-sore"])
        #expect(PulseJSON.decode(c.state.pulse).checkins.first?.triage?.level == .RED)
        #expect(pulse.result?.level == .RED)
    }

    @Test func withoutAModelOnlyTheTemperatureRuleReads() async {
        let (_, pulse) = await pair(device: NoModel(), user: SessionUser(uid: "u1", anonymous: false))
        let reading = await pulse.readText("felt hot, 101.2F")
        #expect(reading?.model == false && reading?.temperature?.celsius == 38.4)
        #expect(await pulse.readText("feeling ok") == nil)
    }

    @Test func demoRosaGetsAWeekAnEcogProposalAClinicAndAReminder() async throws {
        let n = DailyNotifications()
        let (c, pulse) = await pair(device: NoModel(), user: SessionUser(uid: "demo", anonymous: true), notifications: n)
        _ = c.loadSample("rosa")
        c.confirmAllFacts()
        pulse.seedDemoIfNeeded()
        #expect(pulse.state.checkins.count == 6)
        #expect(pulse.state.checkins.last?.triage?.level == .RED)
        #expect(pulse.state.clinic?.afterHours == "(555) 010-0142")
        let p = try #require(pulse.drift.first)
        #expect(p.value == 2)
        #expect(pulse.agenda.first?.id == "pulse-fever")
        pulse.confirmDrift(p)
        #expect(c.state.facts["ecog"]?.value == .number(2))
        #expect(pulse.drift.isEmpty)

        #expect(!pulse.setClinic(name: "", afterHours: "call me", daytime: ""))
        #expect(pulse.setClinic(name: "My clinic", afterHours: "+1 555 010 0199", daytime: ""))
        #expect(pulse.state.clinic?.afterHours == "+1 555 010 0199")

        await pulse.setReminder(true, time: "07:30")
        #expect(n.daily.first?.0 == pulseReminderId && n.daily.first?.1 == 7 && n.daily.first?.2 == 30)
        #expect(n.daily.first?.3 == "Time for your daily check-in.")
    }

    @Test func chillsBringTheSelfCareTipsAndARunOfTiringDaysTheActivityLine() async {
        let (c, pulse) = await pair(device: NoModel(), user: SessionUser(uid: "u1", anonymous: false))
        let r = pulse.save(CheckInDraft(ratings: ["chills": ["frequency": 1], "fatigue": ["severity": 2]]))
        #expect(r.level == .AMBER)
        #expect(r.tips.map(\.id) == ["take-temperature", "keep-numbers"])
        #expect(r.tips.first?.cites.first?.source == "cdc-fever")
        #expect(pulse.activityDays == nil)
        var s = pulse.state
        s.checkins = ["2026-11-19", "2026-11-20"].map { CheckIn(date: $0, at: "\($0)T19:00:00Z", ratings: ["fatigue": ["severity": 2]]) } + s.checkins
        c.updatePulse { _ in PulseJSON.encode(s) }
        #expect(pulse.activityDays == 3)
    }

    @Test func aWeightIsSavedInKgAndTenPercentLostGoesOnTheAgenda() async {
        let (c, pulse) = await pair(device: NoModel(), user: SessionUser(uid: "u1", anonymous: false))
        var s = PulseState()
        s.checkins = [CheckIn(date: "2026-11-01", at: "2026-11-01T19:00:00Z", ratings: [:], weightKg: 70)]
        c.updatePulse { _ in PulseJSON.encode(s) }
        pulse.save(CheckInDraft(ratings: [:], weightKg: 63))
        #expect(PulseJSON.decode(c.state.pulse).checkins.last?.weightKg == 63)
        #expect(pulse.weight?.lossPercent == 10)
        let item = pulse.agenda.first { $0.id == "pulse-weight" }
        #expect(item?.urgency == 2)
    }

    @Test func thePulseRecordKeepsTheWebShape() {
        let s = samplePulse("mei", today: "2026-11-21", program: Self.program)
        #expect(PulseJSON.decode(PulseJSON.encode(s)) == s)
        var weighed = s
        weighed.checkins = s.checkins.map { var c = $0; c.weightKg = 61.3; return c }
        #expect(PulseJSON.decode(PulseJSON.encode(weighed)) == weighed)
        var wrong = s
        wrong.checkins = s.checkins.map { var c = $0; c.weightKg = 900; return c }
        #expect(PulseJSON.decode(PulseJSON.encode(wrong)).checkins.first?.weightKg == nil)
        #expect(s.checkins.last?.triage?.rules == ["diarrhea-lasting", "diarrhea"])
        #expect(cleanPhone(" (555) 010-0142 ") == "(555) 010-0142")
        #expect(cleanPhone("12") == nil)
        #expect(readTemperature("38,1 °C")?.celsius == 38.1)
        #expect(readTemperature("slept 12 hours, walked 200 steps") == nil)
    }
}
