// Hearth on iOS (PRV-14): the open workspace's family circle, mirroring the web's HearthProvider and
// CircleSession and the Android HearthController. It keeps the membership in that workspace's
// encrypted vault, watches the circle, pairs devices with a code (or QR) and a six-number check,
// manages roles and removals by rotating keys, shares facts, results and the screening summary,
// shows and raises alerts, answers relay requests when hosting, and routes judge calls down the
// privacy ladder (JudgeRouting).
import Foundation
import InclusionDomain
import Observation

public enum HearthJoinError: String, Error, Sendable { case NOT_FOUND, EXPIRED }

@MainActor @Observable
public final class HearthController: JudgeRouting {
    public struct Services: Sendable {
        public let crypto: any HearthCryptoPort
        /// Firestore capability mailboxes.
        public let mailbox: any CircleMailboxPort
        /// A fresh in-memory mailbox: the demo's simulated family laptop, on this phone only.
        public let demoMailbox: @Sendable () -> any CircleMailboxPort
        public let device: DeviceModelPort
        public let host: HearthHostPort
        public let notifications: NotificationsPort?
        public let now: @Sendable () -> Date
        /// Watch the mailboxes (the app); tests drive sync() themselves.
        public let live: Bool
        public let relayTimeout: Duration
        public let relayPoll: Duration

        public init(crypto: any HearthCryptoPort, mailbox: any CircleMailboxPort, demoMailbox: @escaping @Sendable () -> any CircleMailboxPort = { MemoryCircleMailbox() },
                    device: DeviceModelPort, host: HearthHostPort, notifications: NotificationsPort?, now: @escaping @Sendable () -> Date = { Date() },
                    live: Bool = true, relayTimeout: Duration = .seconds(90), relayPoll: Duration = .seconds(2)) {
            self.crypto = crypto; self.mailbox = mailbox; self.demoMailbox = demoMailbox; self.device = device; self.host = host
            self.notifications = notifications; self.now = now; self.live = live; self.relayTimeout = relayTimeout; self.relayPoll = relayPoll
        }
    }

    public struct Alert: Identifiable, Equatable, Sendable {
        public let id: String, key: String, name: String, at: String, from: String
    }

    /// A fact a caregiver changed that differs from the patient's own value (the patient decides).
    public struct Suggestion: Identifiable, Equatable, Sendable {
        public let id: String, value: FactInput?, by: String, at: String
    }

    // MARK: State

    public private(set) var loaded = false
    /// Content-free push for this device (nil where Cloud Messaging isn't set up). Never in a demo.
    public var push: HearthPush?
    /// What the Family circle screen shows for push on this device.
    public private(set) var pushStatus: PushStatus = .unavailable
    public private(set) var membership: HearthMembership?
    public private(set) var view = CircleView()
    public private(set) var invite: HearthInvite?
    public private(set) var pending: PendingJoiner?
    public private(set) var joining: Joining?
    public private(set) var joinConfirmed = false
    /// The host this device would use now (rung 2), or nil.
    public private(set) var host: HostInfo?
    /// Relay requests waiting for this device's yes or no (hosting without auto-answer).
    public private(set) var requests: [RelayRequest] = []
    public private(set) var lastChoice: LadderChoice?
    public private(set) var hostReadiness: HostReadiness = .cannot(.unavailable)
    public private(set) var deviceAvailable = false
    public private(set) var isDemo = false
    /// Bumped on every bind (tests and the Pulse bridge read it).
    public private(set) var generation = 0

    /// The words of the quiet notification (from the catalog: the controller never writes copy).
    @ObservationIgnored public var notifyBody: @MainActor (String) -> String = { $0 }

    @ObservationIgnored let services: Services

    /**
     One open workspace: its vault and everything started for it. Every async step captures the Ws
     it started in and saves only if that is still the open one, so a late pairing, sync or relay
     result never lands in another profile's vault (or in a closed one).
     */
    @MainActor final class Ws {
        let vault: VaultPort?
        let demo: Bool
        /// The patient workspace this circle belongs to (PatientController.hearthWorkspace), when known.
        let workspace: Int?
        var circleWatches: [HearthWatch] = []
        var pairWatches: [HearthWatch] = []
        var tasks: [Task<Void, Never>] = []
        var chain: Task<Void, Never>?
        var demoMailbox: (any CircleMailboxPort)?
        var docs: [MailItem] = []
        var seen: Set<String> = []
        var syncing = false
        var syncAgain = false
        init(vault: VaultPort?, demo: Bool, workspace: Int? = nil) { self.vault = vault; self.demo = demo; self.workspace = workspace }
        func close() {
            (circleWatches + pairWatches).forEach { $0.cancel() }
            circleWatches = []; pairWatches = []
            tasks.forEach { $0.cancel() }
            tasks = []
        }
    }

    @ObservationIgnored private var ws: Ws?

    public init(services: Services) { self.services = services }

    // MARK: Derived

    public var role: CircleRole? { membership?.keys.role }
    public var deviceReady: Bool { deviceAvailable && membership?.simulateNoModel != true }
    public var hosting: Bool { membership?.host == true && hostReadiness == .ready }
    /// Rung 2 is the one in use now: no model here, a host online, the rung allowed.
    public var usingFamily: Bool { membership != nil && !deviceReady && membership?.familyRelay == true && host != nil }
    public var familyAnswered: Int { membership?.relayLog.filter { $0.dir == .SENT && $0.outcome == .OK }.reduce(0) { $0 + $1.questions } ?? 0 }

    public var sharedFacts: Facts {
        var out: Facts = [:]
        for (id, f) in view.merged[.facts] ?? [:] { if let fi = hearthFact(f.v) { out[id] = fi } }
        return out
    }

    public var sharedResults: [String: String] { HearthLww.values(view.merged[.results] ?? [:]).compactMapValues(\.stringValue) }
    public var sharedScreening: HearthScreening? { HearthScreening.of(view.merged[.screening]?["last"]?.v) }
    /// Daily Pulse as the patient's device shares it, newest day first.
    public var sharedPulse: [HearthPulseDay] { hearthPulseDays(HearthLww.values(view.merged[.pulse] ?? [:])) }
    public var clinicPhone: String? { view.merged[.circle]?["clinicPhone"]?.v.stringValue }
    /// What the patient shares with the circle right now (both on unless the patient turned one off).
    public var sharing: HearthSharing { HearthShareSwitches.sharing(view.merged[.circle]) }

    public var alerts: [Alert] {
        guard let m = membership else { return [] }
        return (view.merged[.alerts] ?? [:]).compactMap { id, f -> Alert? in
            guard HearthEnvelope.parseAlert(f.v), !m.dismissedAlerts.contains(id), let o = f.v.objectValue else { return nil }
            return Alert(id: id, key: o["key"]!.stringValue!, name: o["params"]?["name"]?.stringValue ?? m.keys.name, at: o["at"]!.stringValue!,
                         from: view.members[f.by]?.name ?? (f.by == m.keys.owner ? "" : ""))
        }.sorted { $0.at > $1.at }
    }

    /// Owner: facts a caregiver changed that differ from this profile's own.
    public func suggestions(_ facts: Facts) -> [Suggestion] {
        guard let m = membership, m.keys.role == .owner else { return [] }
        return (view.merged[.facts] ?? [:]).compactMap { id, f -> Suggestion? in
            if f.by == m.deviceId { return nil }
            if let mine = m.own[.facts]?[id], mine.at >= f.at { return nil }
            let value = hearthFact(f.v)
            if value == facts[id] { return nil }
            return Suggestion(id: id, value: value, by: view.members[f.by]?.name ?? "", at: f.at)
        }.sorted { $0.at > $1.at }
    }

    /// Caregiver: facts in this profile that differ from the shared ones.
    public func localChanges(_ facts: Facts) -> Facts {
        guard role == .caregiver else { return [:] }
        let shared = sharedFacts
        return facts.filter { shared[$0.key] != $0.value }
    }

    // MARK: The workspace

    /// Opens the circle stored in this workspace's vault (nil: signed out or none open yet).
    /// `workspace` names the patient workspace it is (PatientController.hearthWorkspace), so a share
    /// read from another workspace is never published into this one's circle.
    public func bind(_ vault: VaultPort?, demo: Bool, workspace: Int? = nil) async {
        ws?.close()
        let w = Ws(vault: vault, demo: demo, workspace: workspace)
        ws = w
        generation += 1
        loaded = false; membership = nil; view = CircleView(); invite = nil; pending = nil; joining = nil; joinConfirmed = false
        host = nil; requests = []; lastChoice = nil; isDemo = demo
        var m: HearthMembership?
        if let vault { m = HearthJSON.decode(await vault.get(HEARTH_KEY)) }
        guard w === ws else { return }
        membership = m
        loaded = vault != nil
        await refreshHost()
        guard w === ws else { return }
        if m != nil { open(w) }
    }

    public func refreshHost() async {
        let available = await services.device.availability() == .available
        let readiness = await services.host.readiness()
        deviceAvailable = available
        hostReadiness = readiness
    }

    private func mailbox(_ w: Ws, _ m: HearthMembership) -> any CircleMailboxPort {
        if m.transport == .DEMO {
            if w.demoMailbox == nil { w.demoMailbox = services.demoMailbox() }
            return w.demoMailbox!
        }
        return services.mailbox
    }

    private func circle(_ w: Ws, _ m: HearthMembership) -> HearthCircle {
        var c = HearthCircle(crypto: services.crypto, mailbox: mailbox(w, m), now: services.now)
        if m.transport != .DEMO { c.push = push }
        return c
    }

    private func cloud() -> HearthCircle {
        var c = HearthCircle(crypto: services.crypto, mailbox: services.mailbox, now: services.now)
        c.push = push
        return c
    }

    // MARK: Push (content-free; the server never learns what happened)

    /// Refreshes this device's push slot for the open circle and the status the screen shows.
    public func refreshPush() async {
        guard let push, let m = membership, m.transport != .DEMO else { pushStatus = .unavailable; return }
        await push.sync(m)
        pushStatus = await push.status()
    }

    /// Turns push on or off for this device (asks the system for permission the first time).
    @discardableResult
    public func setPush(_ on: Bool) async -> PushEnableResult? {
        guard let push, let m = membership, m.transport != .DEMO else { pushStatus = .unavailable; return nil }
        let result: PushEnableResult?
        if on { result = await push.enable(m) } else { await push.disable(m); result = nil }
        pushStatus = await push.status()
        return result
    }

    /// Watches the circle's documents, this device's key box and its relay inbox.
    private func open(_ w: Ws) {
        guard w === ws, let m = membership else { return }
        if m.transport != .DEMO { Task { @MainActor [weak self] in await self?.refreshPush() } }
        w.circleWatches.forEach { $0.cancel() }
        w.circleWatches = []
        w.docs = []
        if services.live || m.transport == .DEMO {
            let box = mailbox(w, m)
            let kid = services.crypto.keyId(m.device.pub)
            let wake: @Sendable () -> Void = { [weak self] in Task { @MainActor in await self?.sync(w) } }
            w.circleWatches = [
                box.watch(circle: m.keys.circle, box: "hearthDocs", rk: nil, onChange: wake),
                box.watch(circle: m.keys.circle, box: "hearthKeys", rk: kid, onChange: wake),
                box.watch(circle: m.keys.circle, box: "hearthInbox", rk: kid, onChange: wake),
            ]
        }
        recompute(w)
    }

    /// Serializes every change to the membership (one at a time, the newest state each time), and
    /// saves only into the workspace the change started in, while it is still the open one.
    @discardableResult
    private func transact(_ w: Ws, _ f: @escaping @MainActor (HearthMembership?) async -> HearthMembership??) async -> Bool {
        let previous = w.chain
        let task = Task { @MainActor [weak self] () -> Bool in
            await previous?.value
            guard let self, w === self.ws else { return false }
            guard let next = await f(self.membership) else { return false }
            return await self.save(w, next)
        }
        w.chain = Task { _ = await task.value }
        return await task.value
    }

    /// Convenience: a change that needs a membership.
    @discardableResult
    private func mutate(_ w: Ws, _ f: @escaping @MainActor (HearthMembership) async -> HearthMembership?) async -> Bool {
        await transact(w) { m in
            guard let m, let next = await f(m) else { return .none }
            return .some(next)
        }
    }

    private func save(_ w: Ws, _ m: HearthMembership?) async -> Bool {
        guard w === ws else { return false }
        let moved = m?.keys.circle != membership?.keys.circle || m?.transport != membership?.transport
        membership = m
        if let v = w.vault {
            if let m {
                if m.transport == .CLOUD { await v.set(HEARTH_KEY, HearthJSON.encode(m)) }
            } else {
                await v.delete(HEARTH_KEY)
            }
        }
        guard w === ws else { return true }
        if m == nil {
            w.close(); w.docs = []; view = CircleView(); host = nil; requests = []
        } else if moved {
            open(w)
        } else {
            recompute(w)
        }
        return true
    }

    private func recompute(_ w: Ws) {
        guard let m = membership else { return }
        let c = circle(w, m)
        let v = c.readView(m, w.docs)
        view = v
        host = c.pickHost(v, selfId: m.deviceId)
    }

    // MARK: Sync

    /// One pass over the circle: rekeys, documents, the roster check, alerts and relay requests.
    public func sync() async { if let w = ws { await sync(w) } }

    private func sync(_ w: Ws) async {
        guard w === ws, membership != nil else { return }
        if w.syncing { w.syncAgain = true; return }
        w.syncing = true
        defer { w.syncing = false }
        repeat {
            w.syncAgain = false
            await syncOnce(w)
        } while w.syncAgain && w === ws
    }

    private func syncOnce(_ w: Ws) async {
        guard w === ws, let m0 = membership else { return }
        let c0 = circle(w, m0)
        let kid = services.crypto.keyId(m0.device.pub)
        let keys = await c0.mailbox.list(circle: m0.keys.circle, box: "hearthKeys", rk: kid)
        if !keys.isEmpty { await mutate(w) { m in m.keys.circle == m0.keys.circle ? await c0.applyRekey(m, keys) : nil } }
        guard w === ws, let m = membership else { return }
        let c = circle(w, m)
        let docs = await c.mailbox.list(circle: m.keys.circle, box: "hearthDocs", rk: nil)
        guard w === ws, let now = membership, now.keys.circle == m.keys.circle else { return }
        w.docs = docs
        recompute(w)
        // After a rotation: upload again only once the new circle's owner-signed roster lists us.
        if now.awaitingRoster && c.rosterListsMe(now, view) {
            await mutate(w) { m in m.awaitingRoster ? await c.resumeUploads(m) : nil }
        }
        await notifyAlerts(w)
        guard w === ws, let m2 = membership else { return }
        let inbox = await c.mailbox.list(circle: m2.keys.circle, box: "hearthInbox", rk: kid)
        let fresh = await c.readInbox(m2, inbox, members: view.members).filter { w.seen.insert($0.id).inserted }
        for r in fresh {
            guard w === ws, let m = membership else { return }
            if hosting && m.autoServe { await serve(w, r, .OK) }
            else if !hosting { await serve(w, r, .UNAVAILABLE) }
            else { requests.append(r) }
        }
    }

    /// New alerts from others: one quiet notification, then they count as seen on this device.
    private func notifyAlerts(_ w: Ws) async {
        guard let m = membership else { return }
        let fresh = alerts.filter { a in !m.seenAlerts.contains(a.id) && view.merged[.alerts]?[a.id]?.by != m.deviceId }
        guard !fresh.isEmpty else { return }
        let ids = fresh.map(\.id)
        let saved = await mutate(w) { m in
            var next = m
            next.seenAlerts = Array((m.seenAlerts + ids.filter { !m.seenAlerts.contains($0) }).suffix(HearthMembership.seenAlertsMax))
            return next
        }
        if saved, w === ws { await services.notifications?.postCircleAlert(notifyBody(m.keys.name)) }
    }

    private func serve(_ w: Ws, _ r: RelayRequest, _ status: RelayStatus) async {
        guard let m = membership else { return }
        let c = circle(w, m)
        let host = services.host
        // The audit of its own definite answers runs on this device too (ONLY_ON_DEVICE).
        let final = await c.answerRelay(m, r, status: status, audit: host.audit) { req in try await host.answer(req.prompt) }
        let at = HearthCircle.iso(services.now())
        await mutate(w) { m in
            var next = m
            next.log(RelayLogEntry(at: at, dir: final == .DECLINED ? .DECLINED : .SERVED, peer: r.name, questions: r.questions.count, outcome: final))
            return next
        }
    }

    // MARK: Owner

    @discardableResult
    public func create(name: String, deviceName: String) async -> Bool {
        guard let w = ws, membership == nil, let n = cleanHearthName(name), let d = cleanHearthName(deviceName) else { return false }
        let c = cloud()
        let m = await c.announce(c.create(name: n, deviceName: d))
        return await transact(w) { _ in .some(m) }
    }

    public func startInvite(role: CircleRole) async {
        guard let w = ws, let m = membership, m.keys.role == .owner else { return }
        pending = nil
        guard let inv = await circle(w, m).startInvite(m, role: role), w === ws else { return }
        if let old = invite { await circle(w, m).cancelInvite(old) }
        invite = inv
        w.pairWatches.forEach { $0.cancel() }
        if services.live || m.transport == .DEMO {
            w.pairWatches = [mailbox(w, m).watch(circle: inv.pairId, box: "hearthPair", rk: nil) { [weak self] in
                Task { @MainActor in await self?.pollInvite() }
            }]
        }
    }

    /// Reads the joiner's answer, if it has arrived (the six numbers to compare).
    public func pollInvite() async {
        guard let w = ws, let m = membership, let inv = invite, pending == nil else { return }
        let p = await circle(w, m).readAnswer(m, inv)
        guard w === ws, invite == inv, let p else { return }
        pending = p
    }

    /// After both people said the numbers match: let the joiner in.
    public func admit() async {
        guard let w = ws, let inv = invite, let p = pending else { return }
        let saved = await mutate(w) { [weak self] m in
            guard let self else { return nil }
            return await self.circle(w, m).admit(m, inv, p)
        }
        if saved, w === ws { invite = nil; pending = nil; w.pairWatches.forEach { $0.cancel() }; w.pairWatches = [] }
    }

    public func cancelInvite() async {
        guard let w = ws else { return }
        if let inv = invite, let m = membership { await circle(w, m).cancelInvite(inv) }
        guard w === ws else { return }
        invite = nil; pending = nil
        w.pairWatches.forEach { $0.cancel() }; w.pairWatches = []
    }

    /// Removes a member at once: new keys under a new circle id.
    public func revoke(_ deviceId: String) async {
        guard let w = ws, membership?.keys.role == .owner, deviceId != membership?.deviceId else { return }
        await mutate(w) { [weak self] m in
            guard let self else { return nil }
            let c = self.circle(w, m)
            // Every document of the old circle goes, not only the ones this device saw last.
            let docs = await c.mailbox.list(circle: m.keys.circle, box: "hearthDocs", rk: nil)
            return await c.rotate(m, removing: deviceId, oldItems: docs)
        }
    }

    /// Changes what a member can see (caregiver ↔ viewer): the same rotation, keeping the member.
    public func changeRole(_ deviceId: String, to newRole: CircleRole) async {
        guard let w = ws, let m = membership, m.keys.role == .owner, newRole != .owner, let cur = m.roster[deviceId], cur.role != newRole,
              deviceId != m.deviceId else { return }
        await mutate(w) { [weak self] m in
            guard let self else { return nil }
            let c = self.circle(w, m)
            let docs = await c.mailbox.list(circle: m.keys.circle, box: "hearthDocs", rk: nil)
            return await c.rotate(m, removing: nil, roles: [deviceId: newRole], oldItems: docs)
        }
    }

    /// Owner: shares the confirmed facts (as the engine reads them), the possible results and the
    /// last screening's counts with caregivers, when they changed and sharing is on.
    /// `workspace`: the patient workspace the input was read from; nothing is shared into another's circle.
    public func share(facts: Facts, results: [String: String], screening: HearthScreening?, workspace: Int? = nil) async {
        guard let w = ws, workspace == nil || w.workspace == workspace, let m = membership, m.keys.role == .owner, m.share else { return }
        await mutate(w) { [weak self] m in
            // Checked again in turn (mutate runs only while w is the open workspace): a switch
            // turned off while this waited wins.
            guard let self, m.share else { return nil }
            let c = self.circle(w, m)
            var next = m
            let ownFacts = HearthLww.values(m.own[.facts] ?? [:])
            let wantFacts = facts.mapValues(hearthFactJSON)
            if ownFacts != wantFacts {
                var fields: [String: JSONValue?] = wantFacts.mapValues { Optional($0) }
                for id in ownFacts.keys where wantFacts[id] == nil { fields[id] = .some(nil) }
                next = await c.publish(next, .facts, fields)
            }
            let ownResults = HearthLww.values(m.own[.results] ?? [:])
            let wantResults = results.mapValues(JSONValue.string)
            if ownResults != wantResults {
                var fields: [String: JSONValue?] = wantResults.mapValues { Optional($0) }
                for id in ownResults.keys where wantResults[id] == nil { fields[id] = .some(nil) }
                next = await c.publish(next, .results, fields)
            }
            if let screening, m.own[.screening]?["last"]?.v != screening.json {
                next = await c.publish(next, .screening, ["last": screening.json])
            }
            return next == m ? nil : next
        }
    }

    /// Owner: shares these Daily Pulse days (by date); a day no longer listed is withdrawn.
    public func sharePulse(_ days: [String: JSONValue], workspace: Int? = nil) async {
        guard let w = ws, workspace == nil || w.workspace == workspace, let m = membership, m.keys.role == .owner, m.sharePulse else { return }
        await mutate(w) { [weak self] m in
            guard let self, m.sharePulse else { return nil }
            let current = HearthLww.values(m.own[.pulse] ?? [:])
            guard current != days else { return nil }
            var fields: [String: JSONValue?] = days.mapValues { Optional($0) }
            for date in current.keys where days[date] == nil { fields[date] = .some(nil) }
            let next = await self.circle(w, m).publish(m, .pulse, fields)
            return next == m ? nil : next
        }
    }

    /// Owner: keeps this profile's value over a caregiver's suggestion (re-stamped, so it wins).
    public func ignoreSuggestion(_ id: String, current: FactInput?) async {
        guard let w = ws else { return }
        await mutate(w) { [weak self] m in
            guard let self, m.keys.role == .owner else { return nil }
            // With sharing off, a newer tombstone settles it, so "Keep mine" never shares the value.
            return await self.circle(w, m).publish(m, .facts, [id: m.share ? current.map(hearthFactJSON) : nil], restamp: true)
        }
    }

    public func setClinicPhone(_ phone: String) async {
        guard let w = ws else { return }
        let p = phone.trimmingCharacters(in: .whitespaces)
        guard p.isEmpty || p.range(of: "^[+0-9 ()-]{3,24}$", options: .regularExpression) != nil else { return }
        await mutate(w) { [weak self] m in
            guard let self, m.keys.role == .owner else { return nil }
            return await self.circle(w, m).publish(m, .circle, ["clinicPhone": p.isEmpty ? .some(nil) : .string(p)])
        }
    }

    // MARK: Caregiver

    /// Sends this profile's changed facts for the patient to review. Returns how many.
    @discardableResult
    public func sendLocalChanges(_ facts: Facts) async -> Int {
        guard let w = ws else { return 0 }
        let changes = localChanges(facts)
        guard !changes.isEmpty else { return 0 }
        let ok = await mutate(w) { [weak self] m in
            guard let self else { return nil }
            return await self.circle(w, m).publish(m, .facts, changes.mapValues { Optional(hearthFactJSON($0)) })
        }
        return ok ? changes.count : 0
    }

    // MARK: Joining

    /// Reads the code (typed, or a scanned join link) and answers the invite. Nil: compare the numbers next.
    public func join(_ raw: String, deviceName: String) async -> HearthJoinError? {
        guard let w = ws, membership == nil else { return .NOT_FOUND }
        let code = raw.contains("code=") ? HearthPairing.code(fromFragment: raw) : HearthPairing.normalize(raw)
        guard let code, let name = cleanHearthName(deviceName) else { return .NOT_FOUND }
        switch await cloud().answerInvite(code: code, deviceName: name) {
        case .ok(let j):
            guard w === ws else { return nil }
            joining = j; joinConfirmed = false
            return nil
        case .expired: return .EXPIRED
        case .notFound: return .NOT_FOUND
        }
    }

    /// After the person said the numbers match: wait for the owner's signed welcome.
    public func confirmJoin() {
        guard let w = ws, let j = joining else { return }
        joinConfirmed = true
        if services.live {
            w.pairWatches.forEach { $0.cancel() }
            w.pairWatches = [services.mailbox.watch(circle: j.pairId, box: "hearthPair", rk: nil) { [weak self] in
                Task { @MainActor in await self?.pollWelcome() }
            }]
        }
    }

    /// The welcome, once the owner let this device in.
    public func pollWelcome() async {
        guard let w = ws, let j = joining, joinConfirmed else { return }
        guard let m = await cloud().readWelcome(j), w === ws, joining == j else { return }
        joining = nil; joinConfirmed = false
        w.pairWatches.forEach { $0.cancel() }; w.pairWatches = []
        await transact(w) { _ in .some(m) }
    }

    public func cancelJoin() async {
        guard let w = ws else { return }
        if let j = joining { await cloud().cancelJoin(j) }
        guard w === ws else { return }
        joining = nil; joinConfirmed = false
        w.pairWatches.forEach { $0.cancel() }; w.pairWatches = []
    }

    // MARK: Everyone

    public func leave() async {
        guard let w = ws, let m = membership else { return }
        if m.transport != .DEMO { await push?.forget(m) }
        await circle(w, m).leave(m)
        await transact(w) { _ in .some(nil) }
    }

    /// Owner: the switches for what the circle sees (nil keeps one as it is). Off withdraws what was
    /// shared of that kind and tells the circle; back on, the usual sharing publishes it again.
    /// Alerts are never covered.
    public func setSharing(records: Bool? = nil, pulse: Bool? = nil) async {
        guard let w = ws, membership?.keys.role == .owner else { return }
        await mutate(w) { [weak self] m in
            guard let self, m.keys.role == .owner else { return nil }
            var next = m
            next.share = records ?? m.share
            next.sharePulse = pulse ?? m.sharePulse
            let c = self.circle(w, m)
            for write in HearthShareSwitches.writes(next) { next = await c.publish(next, write.kind, write.fields) }
            return next == m ? nil : next
        }
    }

    public func setSettings(familyRelay: Bool? = nil, host: Bool? = nil, autoServe: Bool? = nil, share: Bool? = nil) async {
        if let share { await setSharing(records: share) }
        guard let w = ws else { return }
        await refreshHost()
        let canHost = hostReadiness == .ready
        await mutate(w) { [weak self] m in
            guard let self else { return nil }
            var next = m
            next.familyRelay = familyRelay ?? m.familyRelay
            next.host = host ?? m.host
            next.autoServe = autoServe ?? m.autoServe
            guard host != nil || autoServe != nil else { return next }
            // Announces (or withdraws) this device's model under its roster key.
            return await self.circle(w, m).publish(next, .caps, ["device": .object([
                "name": .string(next.deviceName), "pub": .string(next.device.pub), "canHost": .bool(next.host && canHost), "autoServe": .bool(next.autoServe),
            ])])
        }
    }

    public func answerRequest(_ id: String, yes: Bool) async {
        guard let w = ws, let r = requests.first(where: { $0.id == id }) else { return }
        requests.removeAll { $0.id == id }
        await serve(w, r, yes && hosting ? .OK : .DECLINED)
    }

    /// The integration point for Daily Pulse's red flag: a generic alert, quiet on the lock screen.
    /// False when there is no circle or this device can't raise alerts (a viewer).
    @discardableResult
    public func publishCircleAlert(kind: String, messageKey: String, params: [String: String] = [:]) async -> Bool {
        guard let w = ws, let m = membership, m.keys.role != .viewer else { return false }
        return await mutate(w) { [weak self] m in
            guard let self else { return nil }
            return await self.circle(w, m).publishAlert(m, kind: kind, messageKey: messageKey, params: params)
        }
    }

    public func dismissAlert(_ id: String) async {
        guard let w = ws else { return }
        await mutate(w) { m in
            var next = m
            next.dismissedAlerts = Array((m.dismissedAlerts + [id]).suffix(HearthMembership.seenAlertsMax))
            return next
        }
    }

    // MARK: The demo: a simulated family laptop on this phone

    /**
     Pairs a simulated family laptop (in memory, on this phone) through the real protocol: offer,
     answer, the six numbers, the welcome. This phone then plays one without a model, so trial
     questions take rung 2: sealed to the laptop, answered from the prepared demo pack, validated here.
     */
    public func simulateLaptop(patientName: String, phoneName: String, laptopName: String, verdicts: Verdicts) async {
        guard let w = ws, w.demo, let pn = cleanHearthName(patientName), let phone = cleanHearthName(phoneName),
              let laptopName = cleanHearthName(laptopName) else { return }
        w.tasks.forEach { $0.cancel() }; w.tasks = []
        w.demoMailbox = services.demoMailbox()
        let box = w.demoMailbox!
        let c = HearthCircle(crypto: services.crypto, mailbox: box, now: services.now)
        var m = await c.announce(c.create(name: pn, deviceName: phone, transport: .DEMO))
        m.simulateNoModel = true
        guard let inv = await c.startInvite(m, role: .caregiver), case .ok(let j) = await c.answerInvite(code: inv.code, deviceName: laptopName),
              let p = await c.readAnswer(m, inv), p.sas == j.sas else { return }
        m = await c.admit(m, inv, p)
        guard let laptop = await c.readWelcome(j, transport: .DEMO), w === ws else { return }
        guard await transact(w, { _ in .some(m) }) else { return }
        let poll = services.relayPoll
        let task = Task { [weak self] in
            var lap = laptop
            var advertised = Date.distantPast
            while !Task.isCancelled {
                guard let self, w === self.ws else { return }
                let now = self.services.now()
                if now.timeIntervalSince(advertised) > 5 * 60 {
                    lap = await c.publish(lap, .caps, ["device": .object(["name": .string(lap.deviceName), "pub": .string(lap.device.pub), "canHost": true, "autoServe": true])])
                    advertised = now
                    await self.sync(w)
                }
                let docs = await c.mailbox.list(circle: lap.keys.circle, box: "hearthDocs", rk: nil)
                let members = c.readView(lap, docs).members
                let inbox = await c.mailbox.list(circle: lap.keys.circle, box: "hearthInbox", rk: self.services.crypto.keyId(lap.device.pub))
                for r in await c.readInbox(lap, inbox, members: members) {
                    _ = await c.answerRelay(lap, r, status: .OK) { req in hearthPackReply(req.prompt, req) { verdicts[$0] } }
                }
                try? await Task.sleep(for: poll)
            }
        }
        w.tasks.append(task)
    }

    // MARK: The ladder

    public var handlesDemoPack: Bool { isDemo && membership?.transport == .DEMO }

    /// A judge that climbs down the ladder. Each call re-reads every setting (PRV-01). Only rung 2
    /// differs from the local judge; without a circle every call goes to the local judge unchanged.
    public func route(_ summary: DeidentifiedSummary, _ batch: JudgeBatch, _ mode: PrivacyMode, local: JudgePort) async -> JudgeResult {
        guard let w = ws, let m = membership else { return await local.judge(summary, batch, mode) }
        await refreshHost()
        let choice = Ladder.choose(LadderInput(deviceReady: deviceReady, familyAllowed: m.familyRelay, familyHostReady: host != nil,
                                               cloudConsent: mode == .CLOUD_BACKUP, cloudAllowed: true))
        lastChoice = choice
        guard choice.rung == .FAMILY_DEVICE, let h = host else { return await local.judge(summary, batch, mode) }
        let started = Date()
        // The audit prompts come from the same de-identified summary: nothing new leaves.
        let audits = batch.questions.map { ($0.label, buildAuditPrompt(summary, $0)) }.filter { $0.1.count <= HearthEnvelope.maxAuditPromptChars }
        let out = await circle(w, m).sendRelay(m, host: h, prompt: buildJudgePrompt(summary, batch), questions: batch.questions.map { ($0.label, $0.qhash) },
                                               audits: audits, timeout: services.relayTimeout, poll: services.relayPoll)
        let at = HearthCircle.iso(services.now())
        await mutate(w) { m in
            var next = m
            next.log(RelayLogEntry(at: at, dir: .SENT, peer: h.name, questions: batch.questions.count, outcome: out.status))
            return next
        }
        let ms = Int(Date().timeIntervalSince(started) * 1000)
        switch out {
        case .ok(let text, let byLabel):
            let audits = byLabel.map { r in
                Dictionary(batch.questions.compactMap { q in r[q.label].map { (q.qhash, JudgeReply.text($0)) } }, uniquingKeysWith: { a, _ in a })
            }
            return JudgeResult(reply: .text(text), source: .ON_DEVICE, latencyMs: ms, rung: .FAMILY_DEVICE, audits: audits)
        // Fail closed: a timeout or a refusal leaves this batch Unknown (and retried next time).
        case .timeout: return JudgeResult(reply: .error(.timeout), source: nil, fallback: .timeout, latencyMs: ms, rung: .FAMILY_DEVICE)
        case .declined, .unavailable: return JudgeResult(reply: .error(.busy), source: nil, fallback: .unavailable, latencyMs: ms, rung: .FAMILY_DEVICE)
        }
    }

    /// The rung the last screening used, for the shared summary.
    public func screeningRung(at: String, judgedOnDevice: Int, judgedInCloud: Int) -> JudgeRung {
        let end = HearthHosts.instantMs(at) ?? 0
        let family = membership?.relayLog.contains { e in
            guard e.dir == .SENT, e.outcome == .OK, let t = HearthHosts.instantMs(e.at) else { return false }
            return t <= end + 60_000 && t >= end - 30 * 60_000
        } ?? false
        return family ? .FAMILY_DEVICE : judgedInCloud > 0 ? .CLOUD : judgedOnDevice > 0 ? .THIS_DEVICE : .RULES_ONLY
    }
}
