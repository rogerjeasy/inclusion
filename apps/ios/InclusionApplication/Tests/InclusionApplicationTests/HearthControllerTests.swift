// Hearth on iOS, the application layer: two (or three) devices in one process over a memory mailbox,
// with a stand-in crypto (the real CryptoKit one is tested in InclusionInfra on the shared vectors).
// Pairing with the six numbers, sharing and suggestions, alerts with one quiet notice, revoking and
// changing a role by rotation, the relay down the ladder (host and requester), the demo laptop,
// the vault shape, and the workspace guard: a late step never lands in another profile's vault.
import Foundation
import InclusionDomain
import Testing
@testable import InclusionApplication

/// Valid-looking keys, ids and signatures (lengths the strict parsers accept), and "boxes" that are
/// readable JSON bound to their key and AAD. Not cryptography: enough to test the protocol's logic.
struct FakeHearthCrypto: HearthCryptoPort {
    static let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
    func hash(_ s: String, _ n: Int) -> String {
        var out = ""
        var h: UInt64 = 0xcbf29ce484222325
        var i = 0
        while out.count < n {
            for b in "\(i):\(s)".utf8 { h = (h ^ UInt64(b)) &* 0x100000001b3 }
            for k in 0..<10 where out.count < n { out.append(Self.alphabet[Int((h >> UInt64(k * 6)) & 63)]) }
            i += 1
        }
        return out
    }
    func random(_ n: Int) -> String { String((0..<n).map { _ in Self.alphabet.randomElement()! }) }
    func text(_ v: JSONValue) -> String { HearthCircle.text(v) }

    func newDeviceKey() -> DeviceKey {
        let pub = random(87), sig = random(87)
        return DeviceKey(pub: pub, priv: text(["p": .string(pub)]), sigPub: sig, sigPriv: text(["s": .string(sig)]))
    }
    func keyId(_ pub: String) -> String { hash("kid" + pub, 11) }
    func randomId() -> String { random(22) }
    func newSecret() -> String { random(43) }
    func newPairCode() -> String { String((0..<16).map { _ in HearthPairing.alphabet.randomElement()! }) }
    func pairKeys(_ code: String) -> (pairId: String, key: String) { (hash("pid" + code, 22), hash("pk" + code, 43)) }
    func sas(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String) -> String {
        let d = hash(pairId + ownerPub + ownerSig + joinerPub + joinerSig, 6).unicodeScalars.map { String($0.value % 10) }.joined()
        return "\(d.prefix(3)) \(d.suffix(3))"
    }
    func docId(alertKey: String, label: String) -> String { hash(alertKey + label, 22) }
    func sign(_ sigPriv: String, _ text: String) -> String? {
        guard let s = (try? JSONValue.parse(sigPriv))?["s"]?.stringValue else { return nil }
        return hash(s + text, 86)
    }
    func verify(_ sigPub: String, _ text: String, _ sig: String) -> Bool { hash(sigPub + text, 86) == sig }
    struct Bad: Error {}
    func seal(key: String, aad: String, _ value: JSONValue) throws -> SealedBox {
        SealedBox(ct: Data(text(["k": .string(key), "a": .string(aad), "p": value]).utf8), iv: Data([1]))
    }
    func open(key: String, aad: String, _ box: SealedBox) throws -> JSONValue {
        let o = try JSONValue.parse(String(decoding: box.ct, as: UTF8.self))
        guard o["k"]?.stringValue == key, o["a"]?.stringValue == aad, let p = o["p"] else { throw Bad() }
        return p
    }
    func sealTo(pub: String, aad: String, _ value: JSONValue) throws -> SealedBox {
        SealedBox(ct: Data(text(["to": .string(pub), "a": .string(aad), "p": value]).utf8), iv: Data([2]))
    }
    func openWith(priv: String, aad: String, _ box: SealedBox) throws -> JSONValue {
        let me = (try JSONValue.parse(priv))["p"]?.stringValue
        let o = try JSONValue.parse(String(decoding: box.ct, as: UTF8.self))
        guard o["to"]?.stringValue == me, o["a"]?.stringValue == aad, let p = o["p"] else { throw Bad() }
        return p
    }
}

/// A host whose readiness the test sets; it answers every question UNKNOWN.
final class FakeHost: HearthHostPort, @unchecked Sendable {
    var ready = false
    var prompts: [String] = []
    var reply = #"[{"id":"q1","verdict":"UNKNOWN","facts":[]}]"#
    /// The host's own audit reading (nil: this host runs no audit).
    var auditReading: String?
    var auditPrompts: [String] = []
    func readiness() async -> HostReadiness { ready ? .ready : .cannot(.notSupported) }
    func answer(_ prompt: String) async throws -> String {
        prompts.append(prompt)
        return reply
    }
    var audit: (@Sendable (String) async throws -> String)? {
        guard let auditReading else { return nil }
        return { prompt in self.auditPrompts.append(prompt); return auditReading }
    }
}

/// Slows every write, so a step is still in flight when the workspace changes.
actor SlowMailbox: CircleMailboxPort {
    let inner = MemoryCircleMailbox()
    func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) async throws {
        try? await Task.sleep(for: .milliseconds(30))
        try await inner.put(circle: circle, box: box, id: id, sealed: sealed, v: v, rk: rk, purpose: purpose)
    }
    func get(circle: String, box: String, id: String) async -> MailItem? { await inner.get(circle: circle, box: box, id: id) }
    func list(circle: String, box: String, rk: String?) async -> [MailItem] { await inner.list(circle: circle, box: box, rk: rk) }
    func remove(circle: String, box: String, id: String) async { await inner.remove(circle: circle, box: box, id: id) }
}

@MainActor
struct HearthControllerTests {
    let mailbox = MemoryCircleMailbox()
    let crypto = FakeHearthCrypto()

    func device(_ mailbox: (any CircleMailboxPort)? = nil, model: DeviceModelPort = NoModel(), host: HearthHostPort = FakeHost(),
                notifications: NotificationsPort? = nil) async -> (HearthController, MemoryVault) {
        let c = HearthController(services: .init(crypto: crypto, mailbox: mailbox ?? self.mailbox, device: model, host: host, notifications: notifications,
                                                 live: false, relayTimeout: .seconds(3), relayPoll: .milliseconds(10)))
        let v = MemoryVault()
        await c.bind(v, demo: false)
        return (c, v)
    }

    /// Owner A, and B joined with `role` through the real pairing steps.
    func paired(_ role: CircleRole, notifications: NotificationsPort? = nil) async throws -> (a: HearthController, av: MemoryVault, b: HearthController, bv: MemoryVault) {
        let (a, av) = await device()
        let (b, bv) = await device(notifications: notifications)
        #expect(await a.create(name: "Rosa", deviceName: "Rosa's phone"))
        await a.startInvite(role: role)
        let inv = try #require(a.invite)
        #expect(await b.join(HearthPairing.format(inv.code).lowercased(), deviceName: "Ana's phone") == nil)
        await a.pollInvite()
        let pending = try #require(a.pending)
        #expect(pending.sas == b.joining?.sas)
        #expect(pending.name == "Ana's phone")
        await a.admit()
        b.confirmJoin()
        await b.pollWelcome()
        #expect(b.membership?.keys.role == role)
        await b.sync()
        await a.sync()
        return (a, av, b, bv)
    }

    @Test func pairsWithTheSixNumbersAndKeepsTheCircleInTheWorkspaceVault() async throws {
        let (a, av, b, bv) = try await paired(.caregiver)
        #expect(a.invite == nil && a.pending == nil)
        #expect(a.view.members.count == 2)
        #expect(b.view.members[b.membership!.deviceId]?.role == .caregiver)
        #expect(b.membership?.keys.fullKey != nil)
        // Saved in the web's vault shape, and read back the same.
        let saved = try #require(await bv.get(HEARTH_KEY))
        #expect(HearthJSON.decode(saved) == b.membership)
        #expect(HearthJSON.decode(await av.get(HEARTH_KEY))?.roster.count == 2)
        // A scanned join link works as well as a typed code.
        let (c, _) = await device()
        await a.startInvite(role: .viewer)
        #expect(await c.join("https://inclusion-2fd28-app.web.app/circle/join#code=\(a.invite!.code)", deviceName: "Dad") == nil)
        #expect(await c.join("not a code", deviceName: "Dad") == .NOT_FOUND)
    }

    @Test func sharesTheLastTwoWeeksOfDailyPulseAsLevelsAndRatingsOnly() async throws {
        let (a, _, b, _) = try await paired(.viewer)
        let red = CheckIn(date: "2026-11-21", at: "2026-11-21T09:00:00.000Z", ratings: ["mouth_sores": ["severity": 3]], temperatureC: 38.4,
                          note: "felt hot last night", items: [PulseItem(symptom: "mouth_sores", attribute: "severity", value: 3, quote: "mouth sores")],
                          triage: StoredTriage(level: .RED, rules: ["fever"], revision: 1))
        let old = CheckIn(date: "2026-10-01", at: "2026-10-01T09:00:00.000Z", ratings: ["pain": ["severity": 2]])
        let days = hearthPulseShare([red, old], today: "2026-11-21")
        #expect(Array(days.keys) == ["2026-11-21"])
        #expect(!HearthCircle.text(days["2026-11-21"]!).contains("felt hot") && !HearthCircle.text(days["2026-11-21"]!).contains("quote"))
        await a.sharePulse(days)
        await b.sync()
        // A viewer can open none of it (sealed with the full key).
        #expect(b.sharedPulse.isEmpty)
        let (c, _, d, _) = try await paired(.caregiver)
        await c.sharePulse(days)
        await d.sync()
        #expect(d.sharedPulse == [HearthPulseDay(date: "2026-11-21", level: "RED", worst: ["mouth_sores": 3], temperatureC: 38.4)])
        // A day that leaves the window is withdrawn.
        await c.sharePulse([:])
        await d.sync()
        #expect(d.sharedPulse.isEmpty)
    }

    @Test func sharesFactsAndTheScreeningAndTheOwnerReviewsSuggestions() async throws {
        let (a, _, b, _) = try await paired(.caregiver)
        let facts: Facts = ["ecog": FactInput(value: 1), "her2_status": FactInput(value: "POSITIVE")]
        let screening = HearthScreening(at: "2026-11-21T10:00:00.000Z", trials: 40, possible: 3, conversation: 5, unknown: 2, rung: .FAMILY_DEVICE)
        await a.share(facts: facts, results: ["NCT01234567": "POSSIBLE_MATCH"], screening: screening)
        await b.sync()
        #expect(b.sharedFacts == facts)
        #expect(b.sharedResults == ["NCT01234567": "POSSIBLE_MATCH"])
        #expect(b.sharedScreening == screening)
        // The caregiver changes a fact in its own profile and sends it for review.
        var mine = facts
        mine["ecog"] = FactInput(value: 2)
        #expect(b.localChanges(mine).keys.sorted() == ["ecog"])
        #expect(await b.sendLocalChanges(mine) == 1)
        await a.sync()
        let s = a.suggestions(facts)
        #expect(s.map(\.id) == ["ecog"] && s.first?.value == FactInput(value: 2) && s.first?.by == "Ana's phone")
        // Keep mine: the owner's value is stamped newer, and the suggestion goes away.
        try await Task.sleep(for: .milliseconds(5))
        await a.ignoreSuggestion("ecog", current: facts["ecog"])
        #expect(a.suggestions(facts).isEmpty)
        // Accepting is the patient's own edit: once the profile has the value, nothing is suggested.
        #expect(a.suggestions(mine).isEmpty)
        // A removed fact travels as a removal.
        await a.share(facts: ["ecog": FactInput(value: 1)], results: [:], screening: nil)
        await b.sync()
        #expect(b.sharedFacts.keys.sorted() == ["ecog"] && b.sharedResults.isEmpty)
    }

    @Test func theOwnersSwitchesWithdrawWhatWasSharedKeepAlertsAndShareAgainWhenBackOn() async throws {
        let (a, av, b, _) = try await paired(.caregiver)
        let facts: Facts = ["ecog": FactInput(value: 1)]
        let screening = HearthScreening(at: "2026-11-21T10:00:00.000Z", trials: 40, possible: 3, conversation: 5, unknown: 2, rung: .THIS_DEVICE)
        let days: [String: JSONValue] = ["2026-11-21": .object(["level": "GREEN", "worst": .object([:])])]
        #expect(a.membership?.share == true && a.membership?.sharePulse == true)
        await a.share(facts: facts, results: ["NCT01234567": "POSSIBLE_MATCH"], screening: screening)
        await a.sharePulse(days)
        #expect(await a.publishCircleAlert(kind: "RED_FLAG", messageKey: "hearth.alertMsg.redFlag"))
        await b.sync()
        #expect(b.sharing == HearthSharing() && b.sharedFacts == facts && b.sharedPulse.count == 1)

        // Facts, results and the summary off: withdrawn and said; Daily Pulse and the alert stay.
        await a.setSharing(records: false)
        await b.sync()
        #expect(b.sharing == HearthSharing(records: false, pulse: true))
        #expect(b.sharedFacts.isEmpty && b.sharedResults.isEmpty && b.sharedScreening == nil)
        #expect(b.sharedPulse.count == 1 && b.alerts.count == 1)
        #expect(HearthJSON.decode(await av.get(HEARTH_KEY))?.share == false)
        // While off, nothing goes out, and "Keep mine" sends a removal, never the value.
        await a.share(facts: facts, results: [:], screening: screening)
        await a.ignoreSuggestion("ecog", current: facts["ecog"])
        await b.sync()
        #expect(b.sharedFacts.isEmpty && b.sharedScreening == nil)

        await a.setSharing(pulse: false)
        await a.sharePulse(days)
        await b.sync()
        #expect(b.sharing == HearthSharing(records: false, pulse: false) && b.sharedPulse.isEmpty)

        // Back on: the switches say so, and the usual sharing publishes everything again.
        await a.setSharing(records: true, pulse: true)
        await a.share(facts: facts, results: ["NCT01234567": "POSSIBLE_MATCH"], screening: screening)
        await a.sharePulse(days)
        await b.sync()
        #expect(b.sharing == HearthSharing())
        #expect(b.sharedFacts == facts && b.sharedScreening == screening && b.sharedPulse.count == 1)
    }

    @Test func aCaregiverNeverPublishesSwitchesAndAnOldSingleSwitchFailsClosedForPulse() async throws {
        let (_, _, b, _) = try await paired(.caregiver)
        var m = try #require(b.membership)
        m.share = false; m.sharePulse = false
        #expect(HearthShareSwitches.writes(m).isEmpty)
        // A circle saved before Daily Pulse had its own switch keeps an earlier "off".
        guard case .object(var root) = HearthJSON.encode(m), case .object(var o)? = root["membership"],
              case .object(var settings)? = o["settings"] else { Issue.record("vault shape"); return }
        settings["sharePulse"] = nil
        o["settings"] = .object(settings); root["membership"] = .object(o)
        #expect(HearthJSON.decode(.object(root))?.sharePulse == false)
        settings["share"] = true
        o["settings"] = .object(settings); root["membership"] = .object(o)
        #expect(HearthJSON.decode(.object(root))?.sharePulse == true)
    }

    @Test func aShareReadFromAnotherWorkspaceIsDropped() async throws {
        let (a, _) = await device()
        await a.bind(MemoryVault(), demo: false, workspace: 3)
        #expect(await a.create(name: "Rosa", deviceName: "Rosa's phone"))
        await a.share(facts: ["ecog": FactInput(value: 1)], results: [:], screening: nil, workspace: 5)
        await a.sharePulse(["2026-11-21": .object(["worst": .object([:])])], workspace: 5)
        #expect(a.membership?.own[.facts] == nil && a.membership?.own[.pulse] == nil)
        await a.share(facts: ["ecog": FactInput(value: 1)], results: [:], screening: nil, workspace: 3)
        #expect(a.membership?.own[.facts]?["ecog"] != nil)
    }

    @Test func anAlertShowsOnceWithOneQuietNoticeAndAViewerCantRaiseOne() async throws {
        let notifications = FakeNotifications()
        let (a, _, b, _) = try await paired(.viewer, notifications: notifications)
        b.notifyBody = { "\($0) may need a call." }
        #expect(await a.publishCircleAlert(kind: "RED_FLAG", messageKey: "hearth.alertMsg.redFlag"))
        await b.sync()
        await b.sync()
        #expect(b.alerts.count == 1 && b.alerts.first?.key == "hearth.alertMsg.redFlag" && b.alerts.first?.name == "Rosa")
        #expect(notifications.quiet == ["Rosa may need a call."])
        // A viewer reads alerts only: no facts, and it can't raise one.
        await a.share(facts: ["ecog": FactInput(value: 1)], results: [:], screening: nil)
        await b.sync()
        #expect(b.sharedFacts.isEmpty)
        #expect(await b.publishCircleAlert(kind: "TEST", messageKey: "hearth.alertMsg.test") == false)
        await b.dismissAlert(b.alerts[0].id)
        #expect(b.alerts.isEmpty)
        // Unknown message keys never go out.
        #expect(await a.publishCircleAlert(kind: "RED_FLAG", messageKey: "free text") == false)
    }

    @Test func revokingRotatesToANewCircleTheRemovedDeviceCantFollow() async throws {
        let (a, _, b, _) = try await paired(.caregiver)
        let (c, _) = await device()
        await a.startInvite(role: .viewer)
        _ = await c.join(a.invite!.code, deviceName: "Dad")
        await a.pollInvite(); await a.admit()
        c.confirmJoin(); await c.pollWelcome()
        await a.share(facts: ["ecog": FactInput(value: 1)], results: [:], screening: nil)
        let old = try #require(a.membership?.keys)
        let bId = try #require(b.membership?.deviceId)

        await a.revoke(bId)
        let new = try #require(a.membership?.keys)
        #expect(new.circle != old.circle && new.epoch == 2 && new.alertKey != old.alertKey)
        #expect(a.membership?.roster[bId] == nil)
        #expect(await mailbox.count(circle: old.circle, box: "hearthDocs") == 0)
        // The viewer that stays moves under the owner's signature, then uploads once the roster lists it.
        await c.sync()
        #expect(c.membership?.keys.circle == new.circle && c.membership?.keys.fullKey == nil)
        #expect(c.membership?.awaitingRoster == false)
        // The removed caregiver gets no rekey and its old circle is empty.
        await b.sync()
        #expect(b.membership?.keys.circle == old.circle)
        #expect(b.sharedFacts.isEmpty)
    }

    @Test func changingARoleRotatesAndTheMemberLosesTheFullKey() async throws {
        let (a, _, b, _) = try await paired(.caregiver)
        let bId = try #require(b.membership?.deviceId)
        await a.changeRole(bId, to: .viewer)
        #expect(a.membership?.roster[bId]?.role == .viewer && a.membership?.keys.epoch == 2)
        await a.share(facts: ["ecog": FactInput(value: 1)], results: [:], screening: nil)
        await b.sync()
        #expect(b.membership?.keys.role == .viewer && b.membership?.keys.fullKey == nil)
        #expect(b.sharedFacts.isEmpty)
        #expect(b.view.members[bId]?.role == .viewer)
        // And back: a caregiver again reads facts in the next circle.
        await a.changeRole(bId, to: .caregiver)
        await b.sync()
        #expect(b.membership?.keys.role == .caregiver && b.sharedFacts["ecog"] == FactInput(value: 1))
    }

    func batch() throws -> (DeidentifiedSummary, JudgeBatch) {
        let summary = try summarize(["ecog": FactInput(value: 1, observedAt: "2026-11-01")], "2026-11-21")
        return (summary, JudgeBatch(questions: [JudgeQuestion(label: "q1", qhash: "h1", question: "ECOG 0-1", facts: ["ecog"])]))
    }

    @Test func aPhoneWithoutAModelBorrowsAFamilyHostAndTheAnswerIsValidatedHere() async throws {
        let (a, _, b, _) = try await paired(.caregiver)
        let host = FakeHost()
        host.ready = true
        // B is the host: its controller uses a ready host port.
        let hb = HearthController(services: .init(crypto: crypto, mailbox: mailbox, device: FakeDevice(), host: host, notifications: nil,
                                                  live: false, relayTimeout: .seconds(3), relayPoll: .milliseconds(10)))
        let bv = MemoryVault()
        await bv.set(HEARTH_KEY, HearthJSON.encode(b.membership))
        await hb.bind(bv, demo: false)
        await hb.setSettings(host: true, autoServe: true)
        await a.sync()
        #expect(a.host?.name == "Ana's phone" && a.usingFamily)
        let (summary, batch) = try batch()
        let local = FakeJudge()
        let asking = Task { await a.route(summary, batch, .DEVICE_ONLY, local: local) }
        for _ in 0..<100 { await hb.sync(); try await Task.sleep(for: .milliseconds(10)) }
        let r = await asking.value
        #expect(r.source == .ON_DEVICE && local.calls == 0)
        #expect(r.rung == .FAMILY_DEVICE, "the screening labels these answers as a family device's")
        guard case .text(let text) = r.reply else { Issue.record("no text"); return }
        #expect(validateJudgeReply(.text(text), batch, summary).allSatisfy { $0.verdict == .unknown })
        #expect(host.prompts.first?.hasPrefix(HearthEnvelope.judgePromptPrefix) == true)
        #expect(a.lastChoice?.rung == .FAMILY_DEVICE)
        #expect(a.membership?.relayLog.last?.dir == .SENT && a.familyAnswered == 1)
        #expect(hb.membership?.relayLog.last?.dir == .SERVED)
    }

    @Test func theHostAuditsOnItsOwnDeviceOnlyWhatItAnsweredDefinitely() async throws {
        let (a, _, b, _) = try await paired(.caregiver)
        let host = FakeHost()
        host.ready = true
        host.reply = #"[{"id":"q1","verdict":"APPLIES","facts":["F1"]},{"id":"q2","verdict":"UNKNOWN","facts":[]}]"#
        let reading = #"{"value":"60","check":"60 is at least 18","verdict":"TRUE"}"#
        host.auditReading = reading
        let hb = HearthController(services: .init(crypto: crypto, mailbox: mailbox, device: FakeDevice(), host: host, notifications: nil,
                                                  live: false, relayTimeout: .seconds(3), relayPoll: .milliseconds(10)))
        let bv = MemoryVault()
        await bv.set(HEARTH_KEY, HearthJSON.encode(b.membership))
        await hb.bind(bv, demo: false)
        await hb.setSettings(host: true, autoServe: true)
        await a.sync()
        let (summary, batch) = try batch()
        let asking = Task { await a.route(summary, batch, .DEVICE_ONLY, local: FakeJudge()) }
        for _ in 0..<100 { await hb.sync(); try await Task.sleep(for: .milliseconds(10)) }
        let r = await asking.value
        #expect(r.rung == .FAMILY_DEVICE)
        // Only q1 (definite) is asked again, with the requester's own audit prompt for it.
        let q1 = try #require(batch.questions.first { $0.label == "q1" })
        #expect(host.auditPrompts == [buildAuditPrompt(summary, q1)])
        #expect(r.audits?.count == 1)
        if case .text(let t)? = r.audits?[q1.qhash] { #expect(t == reading) } else { Issue.record("no reading for q1") }
    }

    @Test func aHostThatCantLendItsAIAnswersUnavailableAndTheBatchStaysUnknown() async throws {
        let (a, _, b, _) = try await paired(.caregiver)
        // B advertises by hand (as a web host would), but its own model is not ready to serve.
        _ = b
        let bm = try #require(b.membership)
        let c = HearthCircle(crypto: crypto, mailbox: mailbox)
        _ = await c.publish(bm, .caps, ["device": .object(["name": "Ana's phone", "pub": .string(bm.device.pub), "canHost": true, "autoServe": true])])
        await a.sync()
        #expect(a.host != nil)
        let (summary, batch) = try batch()
        let asking = Task { await a.route(summary, batch, .DEVICE_ONLY, local: FakeJudge()) }
        for _ in 0..<50 { await b.sync(); try await Task.sleep(for: .milliseconds(10)) }
        let r = await asking.value
        #expect(r.reply == .error(.busy) && r.source == nil && r.rung == .FAMILY_DEVICE)
        #expect(a.membership?.relayLog.last?.outcome == .UNAVAILABLE)
        #expect(b.hostReadiness == .cannot(.notSupported))
    }

    @Test func withoutACircleEveryCallGoesToTheLocalJudgeUnchanged() async throws {
        let (a, _) = await device()
        let local = FakeJudge()
        let (summary, batch) = try batch()
        let r = await a.route(summary, batch, .CLOUD_BACKUP, local: local)
        #expect(local.modes == [.CLOUD_BACKUP] && r.rung == nil)
        #expect(!a.handlesDemoPack && a.lastChoice == nil)
    }

    @Test func theDemoLaptopAnswersFromThePackThroughTheRealProtocol() async throws {
        let c = HearthController(services: .init(crypto: crypto, mailbox: mailbox, device: FakeDevice(), host: FakeHost(), notifications: nil,
                                                 live: false, relayTimeout: .seconds(3), relayPoll: .milliseconds(10)))
        let v = MemoryVault()
        await c.bind(v, demo: true)
        await c.simulateLaptop(patientName: "Rosa", phoneName: "Rosa's phone", laptopName: "Ana's laptop", verdicts: ["h1": .applies])
        for _ in 0..<30 where c.host == nil { await c.sync(); try await Task.sleep(for: .milliseconds(10)) }
        #expect(c.membership?.transport == .DEMO && c.membership?.simulateNoModel == true)
        #expect(c.handlesDemoPack && c.usingFamily && c.host?.name == "Ana's laptop")
        // A demo circle lives in memory only: nothing goes to the vault or the cloud mailbox.
        #expect(await v.get(HEARTH_KEY) == nil)
        let (summary, batch) = try batch()
        let r = await c.route(summary, batch, .DEVICE_ONLY, local: FakeJudge())
        let verdicts = validateJudgeReply(r.reply, batch, summary)
        #expect(verdicts.first?.verdict == .applies, "\(r.reply) \(String(describing: c.lastChoice)) \(buildJudgePrompt(summary, batch))")
    }

    @Test func aLateStepNeverLandsInAnotherWorkspace() async throws {
        let slow = SlowMailbox()
        let (a, v1) = await device(slow)
        let creating = Task { await a.create(name: "Rosa", deviceName: "Phone") }
        try await Task.sleep(for: .milliseconds(10))
        let v2 = MemoryVault()
        await a.bind(v2, demo: false)
        #expect(await creating.value == false)
        let (s1, s2) = (await v1.get(HEARTH_KEY), await v2.get(HEARTH_KEY))
        #expect(s1 == nil && s2 == nil && a.membership == nil)

        // Mid-pairing: the welcome arrives after the person switched profile.
        let (owner, _) = await device()
        _ = await owner.create(name: "Rosa", deviceName: "Rosa's phone")
        await owner.startInvite(role: .caregiver)
        let (b, bv1) = await device()
        _ = await b.join(owner.invite!.code, deviceName: "Ana")
        b.confirmJoin()
        await owner.pollInvite(); await owner.admit()
        let bv2 = MemoryVault()
        await b.bind(bv2, demo: false)
        await b.pollWelcome()
        #expect(b.membership == nil && b.joining == nil)
        let (b1, b2) = (await bv1.get(HEARTH_KEY), await bv2.get(HEARTH_KEY))
        #expect(b1 == nil && b2 == nil)
        #expect(b.generation == 2)
    }

    @Test func eachProfileOpensItsOwnCircle() async throws {
        let (a, v1) = await device()
        _ = await a.create(name: "Rosa", deviceName: "Phone")
        let rosa = a.membership?.keys.circle
        let v2 = MemoryVault()
        await a.bind(v2, demo: false)
        #expect(a.membership == nil && a.loaded)
        _ = await a.create(name: "Dad", deviceName: "Phone")
        await a.bind(v1, demo: false)
        #expect(a.membership?.keys.circle == rosa && a.membership?.keys.name == "Rosa")
        await a.leave()
        #expect(await v1.get(HEARTH_KEY) == nil && a.membership == nil)
    }

    @Test func pushRegistersWhenTurnedOnAndForgetsTheSlotOnLeave() async throws {
        let fake = FakePushStack()
        let (a, _) = await device()
        a.push = HearthPush(crypto: crypto, services: HearthPushServices(messaging: fake, store: fake, toggle: fake))
        #expect(await a.create(name: "Rosa", deviceName: "Rosa's phone"))
        #expect(await a.setPush(true) == .on)
        #expect(a.pushStatus == .on)
        #expect(fake.registered.count == 1 && fake.registered.first?.token == "tok-1")
        await a.leave()
        #expect(fake.unregistered == 1, "leaving forgets this device's push slot")
    }

    @Test func aDeviceThatCantHostSaysWhy() async {
        let host = DeviceModelHearthHost(device: NoModel())
        #expect(await host.readiness() == .cannot(.unavailable))
        #expect(await DeviceModelHearthHost(device: FakeDevice()).readiness() == .cannot(.notSupported))
        #expect(await DeviceModelHearthHost(device: FakeDevice(), judgeText: { _ in "[]" }).readiness() == .ready)
    }

    @Test func aPhoneWithAModelAuditsARelayedAnswerOnTheDevice() async throws {
        let device = FakeDevice()
        device.readings[.relayAudit] = ["value": "60", "check": "60 is at least 18", "verdict": "TRUE"]
        #expect(DeviceModelHearthHost(device: device, judgeText: relayJudgeText(device)).audit == nil, "no audit task: answers go back unaudited")
        let host = DeviceModelHearthHost(device: device, judgeText: relayJudgeText(device), auditText: relayAuditText(device))
        let audit = try #require(host.audit)
        let text = try await audit(HearthEnvelope.auditPromptPrefix + " …")
        #expect(device.calls == [.relayAudit], "only the on-device audit task runs")
        #expect(readAuditReply(.text(text)) == .applies)
    }

    @Test func aPhoneWithAModelLendsItOnTheDevice() async throws {
        let device = FakeDevice()
        device.readings[.relayJudge] = [["id": "q1", "verdict": "APPLIES", "facts": ["F7"]]]
        let host = DeviceModelHearthHost(device: device, judgeText: relayJudgeText(device))
        #expect(await host.readiness() == .ready)
        let text = try await host.answer("q1 (inclusion) …")
        #expect(device.calls == [.relayJudge], "only the on-device relay task runs")
        #expect(text.contains("\"verdict\":\"APPLIES\"") && text.contains("\"q1\""))
    }
}

struct HearthPieceTests {
    @Test func pulseFiresOncePerNewlySavedRedCheckIn() {
        var b = PulseAlertBridge()
        let r1 = b.observe(workspace: 1, at: "t1", level: .RED) // already there when the app opened
        #expect(!r1)
        let r2 = b.observe(workspace: 1, at: "t1", level: .RED)
        #expect(!r2)
        let r3 = b.observe(workspace: 1, at: "t2", level: .RED)
        #expect(r3)
        let r4 = b.observe(workspace: 1, at: "t2", level: .RED)
        #expect(!r4)
        let r5 = b.observe(workspace: 1, at: "t3", level: .AMBER)
        #expect(!r5)
        let r6 = b.observe(workspace: 2, at: "t9", level: .RED) // another profile: a new baseline
        #expect(!r6)
        let r7 = b.observe(workspace: 2, at: "t10", level: .RED)
        #expect(r7)
        var empty = PulseAlertBridge()
        let r8 = empty.observe(workspace: 1, at: nil, level: nil)
        #expect(!r8)
        let r9 = empty.observe(workspace: 1, at: "t1", level: .RED)
        #expect(r9)
    }

    @Test func packReplyCitesOnlyKnownFacts() {
        let prompt = "FACTS\nF1 ecog=1\nF2 lvef=UNKNOWN\n\nQUESTIONS\nq1 ECOG 0-1 [facts: F1]\nq2 Heart ok [facts: F2]\nq3 Other [facts: ]"
        let req = RelayRequest(id: "x", from: "p", name: "n", prompt: prompt, questions: [("q1", "a"), ("q2", "b"), ("q3", "c")], at: "t")
        let out = hearthPackReply(prompt, req) { ["a": .applies, "b": .doesNotApply][$0] }
        #expect(out == #"[{"facts":["F1"],"id":"q1","verdict":"APPLIES"},{"facts":[],"id":"q2","verdict":"UNKNOWN"},{"facts":[],"id":"q3","verdict":"UNKNOWN"}]"#)
    }

    @Test func aDamagedVaultCopyMeansNoCircle() {
        #expect(HearthJSON.decode(nil) == nil)
        #expect(HearthJSON.decode(["v": 1, "membership": ["device": "x"]]) == nil)
        #expect(HearthJSON.decode(HearthJSON.encode(nil)) == nil)
    }
}

/// Cloud Messaging and the push store, in memory: what a circle registers, pings and forgets.
final class FakePushStack: PushMessagingPort, HearthPushStorePort, PushSwitchPort, @unchecked Sendable {
    var on = false
    var registered: [(circle: String, token: String)] = []
    var unregistered = 0
    var pings = 0
    func permission() async -> PushPermission { .granted }
    func requestPermission() async -> PushPermission { .granted }
    func token() async -> String? { "tok-1" }
    func ensureAuth(_ c: PushCircle) async {}
    func register(_ c: PushCircle, token: String) async throws { registered.append((c.circle, token)) }
    func unregister(_ c: PushCircle) async { unregistered += 1 }
    func ping(_ c: PushCircle, id: String) async throws { pings += 1 }
    func isOn() -> Bool { on }
    func set(_ on: Bool) { self.on = on }
}
