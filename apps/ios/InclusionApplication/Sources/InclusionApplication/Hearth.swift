// Hearth (PRV-14) on iOS: the family circle protocol, format hearth-1 (the same as
// apps/web/src/application/hearth/circle.ts and relay.ts, and the Android HearthCircle). Every
// message is signed by its writer; the roster must verify under the owner key pinned at pairing,
// rekeys too; relays go only to the roster key of an owner or caregiver host. iOS creates and owns
// circles, invites with a code or QR and a six-number check, rotates keys to a new circle id to
// remove a member (or change a role), joins circles, syncs, raises alerts and relays judge batches.
import Foundation
import InclusionDomain

// MARK: - Ports

public struct DeviceKey: Sendable, Equatable {
    /// ECDH P-256 public key (boxes to this device), and its private key as JWK text (vault only).
    public let pub: String, priv: String
    /// ECDSA P-256 public key (this device's signatures), and its private key as JWK text.
    public let sigPub: String, sigPriv: String
    public init(pub: String, priv: String, sigPub: String, sigPriv: String) {
        self.pub = pub; self.priv = priv; self.sigPub = sigPub; self.sigPriv = sigPriv
    }
}

public struct SealedBox: Sendable, Equatable {
    public let ct: Data, iv: Data
    public init(ct: Data, iv: Data) { self.ct = ct; self.iv = iv }
}

public protocol HearthCryptoPort: Sendable {
    func newDeviceKey() -> DeviceKey
    func keyId(_ pub: String) -> String
    /// 128 random bits, base64url: a circle, mailbox or message id.
    func randomId() -> String
    /// 32 random bytes, base64url: a circle key.
    func newSecret() -> String
    /// A fresh 16-character pairing code (80 random bits).
    func newPairCode() -> String
    func pairKeys(_ code: String) -> (pairId: String, key: String)
    func sas(pairId: String, ownerPub: String, ownerSig: String, joinerPub: String, joinerSig: String) -> String
    func docId(alertKey: String, label: String) -> String
    func sign(_ sigPriv: String, _ text: String) -> String?
    func verify(_ sigPub: String, _ text: String, _ sig: String) -> Bool
    func seal(key: String, aad: String, _ value: JSONValue) throws -> SealedBox
    func open(key: String, aad: String, _ box: SealedBox) throws -> JSONValue
    func sealTo(pub: String, aad: String, _ value: JSONValue) throws -> SealedBox
    func openWith(priv: String, aad: String, _ box: SealedBox) throws -> JSONValue
}

public struct MailItem: Sendable {
    public let id: String, box: SealedBox, v: Int, rk: String?
    public init(id: String, box: SealedBox, v: Int, rk: String? = nil) { self.id = id; self.box = box; self.v = v; self.rk = rk }
}

/// Stops a mailbox watch.
public final class HearthWatch: @unchecked Sendable {
    private let stop: @Sendable () -> Void
    public init(_ stop: @escaping @Sendable () -> Void) { self.stop = stop }
    public func cancel() { stop() }
}

public protocol CircleMailboxPort: Sendable {
    /// Writes ciphertext; the Firestore adapter records it on the privacy ledger first. `purpose`
    /// overrides the box's own (a relay answer vs a request).
    func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) async throws
    func get(circle: String, box: String, id: String) async -> MailItem?
    func list(circle: String, box: String, rk: String?) async -> [MailItem]
    func remove(circle: String, box: String, id: String) async
    /// Calls `onChange` whenever the box (only the documents for `rk`, when given) may have changed.
    func watch(circle: String, box: String, rk: String?, onChange: @escaping @Sendable () -> Void) -> HearthWatch
}

public extension CircleMailboxPort {
    func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?) async throws {
        try await put(circle: circle, box: box, id: id, sealed: sealed, v: v, rk: rk, purpose: nil)
    }

    /// Polls (adapters with live listeners override it).
    func watch(circle: String, box: String, rk: String?, onChange: @escaping @Sendable () -> Void) -> HearthWatch {
        let task = Task {
            while !Task.isCancelled {
                onChange()
                try? await Task.sleep(for: .seconds(4))
            }
        }
        return HearthWatch { task.cancel() }
    }
}

/// Both "devices" in one process: the demo's simulated family laptop (and tests). No network.
public actor MemoryCircleMailbox: CircleMailboxPort {
    private var store: [String: [String: MailItem]] = [:]
    public init() {}
    public func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) async throws {
        store["\(circle)/\(box)", default: [:]][id] = MailItem(id: id, box: sealed, v: v, rk: rk)
    }
    public func get(circle: String, box: String, id: String) async -> MailItem? { store["\(circle)/\(box)"]?[id] }
    public func list(circle: String, box: String, rk: String?) async -> [MailItem] {
        (store["\(circle)/\(box)"] ?? [:]).values.filter { rk == nil || $0.rk == rk }.sorted { $0.id < $1.id }
    }
    public func remove(circle: String, box: String, id: String) async { store["\(circle)/\(box)"]?[id] = nil }
    public func count(circle: String, box: String) -> Int { store["\(circle)/\(box)"]?.count ?? 0 }
}

// MARK: - State

public struct CircleKeys: Sendable, Equatable {
    public let circle: String, epoch: Int, role: CircleRole, alertKey: String, fullKey: String?, owner: String, ownerSig: String, name: String

    public init(circle: String, epoch: Int, role: CircleRole, alertKey: String, fullKey: String?, owner: String, ownerSig: String, name: String) {
        self.circle = circle; self.epoch = epoch; self.role = role; self.alertKey = alertKey; self.fullKey = fullKey
        self.owner = owner; self.ownerSig = ownerSig; self.name = name
    }

    public init?(_ o: [String: JSONValue]) {
        guard let c = HearthEnvelope.str(o["circle"]), let e = HearthEnvelope.int(o["epoch"]),
              let r = CircleRole(rawValue: HearthEnvelope.str(o["role"]) ?? ""), let a = HearthEnvelope.str(o["alertKey"]),
              let ow = HearthEnvelope.str(o["owner"]), let os = HearthEnvelope.str(o["ownerSig"]), let n = HearthEnvelope.str(o["name"]) else { return nil }
        circle = c; epoch = e; role = r; alertKey = a; fullKey = HearthEnvelope.str(o["fullKey"]); owner = ow; ownerSig = os; name = n
    }

    /// The key fields, as a welcome or rekey carries them (without `t`, `v` and `from`).
    public var fields: [String: JSONValue] {
        var o: [String: JSONValue] = ["circle": .string(circle), "epoch": .number(Double(epoch)), "role": .string(role.rawValue),
                                      "alertKey": .string(alertKey), "owner": .string(owner), "ownerSig": .string(ownerSig), "name": .string(name)]
        if let fullKey { o["fullKey"] = .string(fullKey) }
        return o
    }

    func with(role: CircleRole) -> CircleKeys {
        CircleKeys(circle: circle, epoch: epoch, role: role, alertKey: alertKey, fullKey: role == .viewer ? nil : fullKey,
                   owner: owner, ownerSig: ownerSig, name: name)
    }
}

public struct MemberInfo: Sendable, Equatable {
    public let name: String, role: CircleRole, pub: String, sig: String
    public init(name: String, role: CircleRole, pub: String, sig: String) { self.name = name; self.role = role; self.pub = pub; self.sig = sig }

    public var json: JSONValue { .object(["name": .string(name), "role": .string(role.rawValue), "pub": .string(pub), "sig": .string(sig)]) }

    public static func of(_ v: JSONValue?) -> MemberInfo? {
        guard HearthEnvelope.parseMember(v), let o = v?.objectValue else { return nil }
        return MemberInfo(name: o["name"]!.stringValue!, role: CircleRole(rawValue: o["role"]!.stringValue!)!, pub: o["pub"]!.stringValue!, sig: o["sig"]!.stringValue!)
    }
}

public enum HearthTransport: String, Sendable { case CLOUD, DEMO }

/// One relay, for the relay log: this device asked (SENT) or was asked (SERVED / DECLINED).
public struct RelayLogEntry: Sendable, Equatable {
    public enum Direction: String, Sendable { case SENT, SERVED, DECLINED }
    public let at: String, dir: Direction, peer: String, questions: Int, outcome: RelayStatus, rung: JudgeRung
    public init(at: String, dir: Direction, peer: String, questions: Int, outcome: RelayStatus, rung: JudgeRung = .FAMILY_DEVICE) {
        self.at = at; self.dir = dir; self.peer = peer; self.questions = questions; self.outcome = outcome; self.rung = rung
    }
}

/// What a relay ended as (the web's RelayStatus plus TIMEOUT for the requester).
public enum RelayStatus: String, Sendable { case OK, TIMEOUT, DECLINED, UNAVAILABLE }

public struct HearthMembership: Sendable, Equatable {
    public var device: DeviceKey
    public var deviceId: String
    public var deviceName: String
    public var keys: CircleKeys
    public var transport: HearthTransport = .CLOUD
    /// The owner's roster (also published as the members document); empty for other members.
    public var roster: [String: MemberInfo] = [:]
    public var own: [DocKind: [String: HearthField]] = [:]
    /// Rung 2 of the ladder: send de-identified batches to a family device (default on).
    public var familyRelay = true
    /// Lend this device's on-device model to the circle.
    public var host = false
    public var autoServe = false
    /// Owner: share facts, results and the screening summary with caregivers (default on).
    public var share = true
    /// Owner: share the last days of Daily Pulse with caregivers (default on).
    public var sharePulse = true
    /// Demo only: this phone plays one without a model, so the family rung is used.
    public var simulateNoModel = false
    public var seenAlerts: [String] = []
    public var dismissedAlerts: [String] = []
    public var relayLog: [RelayLogEntry] = []
    public var joinedAt = ""
    /// After a rekey: nothing is uploaded until an owner-signed roster in the new circle lists us.
    public var awaitingRoster = false

    public init(device: DeviceKey, deviceId: String, deviceName: String, keys: CircleKeys) {
        self.device = device; self.deviceId = deviceId; self.deviceName = deviceName; self.keys = keys
    }

    public static let relayLogMax = 50
    public static let seenAlertsMax = 100

    public mutating func log(_ e: RelayLogEntry) { relayLog = Array((relayLog + [e]).suffix(Self.relayLogMax)) }
}

public struct HostInfo: Sendable, Equatable {
    public let deviceId: String, name: String, pub: String, sig: String, at: String
    public init(deviceId: String, name: String, pub: String, sig: String, at: String) {
        self.deviceId = deviceId; self.name = name; self.pub = pub; self.sig = sig; self.at = at
    }
}

public struct CircleView: Sendable, Equatable {
    public var members: [String: MemberInfo] = [:]
    public var hosts: [String: HostInfo] = [:]
    public var merged: [DocKind: [String: HearthField]] = [:]
    public init() {}
}

public struct Joining: Sendable, Equatable {
    public let pairId: String, key: String, ownerPub: String, ownerSig: String, ownerName: String, device: DeviceKey, deviceName: String, sas: String
}

/// An invite the owner made: the code (shown and drawn as a QR) and the pairing mailbox it opens.
public struct HearthInvite: Sendable, Equatable {
    public let code: String, pairId: String, key: String, role: CircleRole, expiresAt: String
}

/// The joiner's answer, once it arrived: its keys and the six numbers the owner compares.
public struct PendingJoiner: Sendable, Equatable {
    public let pub: String, sig: String, name: String, sas: String
}

/// A judge batch another member asked this device to answer (verified against the roster).
public struct RelayRequest: Sendable, Equatable, Identifiable {
    public let id: String, from: String, name: String, prompt: String, questions: [(label: String, qhash: String)], at: String
    /// The requester's audit prompt per question label (empty: no audit asked for).
    public var audits: [(label: String, prompt: String)] = []
    public static func == (a: Self, b: Self) -> Bool { a.id == b.id && a.from == b.from && a.prompt == b.prompt }
}

public enum JoinResult: Sendable { case ok(Joining), notFound, expired }
public enum RelayOutcome: Sendable, Equatable {
    /// `audits`: the host's own audit readings by label, when it ran the audit (nil: it didn't).
    case ok(String, audits: [String: String]? = nil), timeout, declined, unavailable
    public var status: RelayStatus {
        switch self { case .ok: .OK; case .timeout: .TIMEOUT; case .declined: .DECLINED; case .unavailable: .UNAVAILABLE }
    }
}

/// Minutes an invite code works (domain/hearth/pairing.ts PAIR_TTL_MINUTES).
public let HEARTH_PAIR_TTL_MINUTES = 15

/// A plain display name: trimmed, single-spaced, at most 40 characters (the web's cleanName).
public func cleanHearthName(_ s: String) -> String? {
    let n = String(s.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(40))
    return n.isEmpty ? nil : n
}

// MARK: - Protocol

public struct HearthCircle: Sendable {
    let crypto: any HearthCryptoPort
    let mailbox: any CircleMailboxPort
    let now: @Sendable () -> Date
    /// Content-free push (optional): every alert also writes a signed, content-free ping.
    public var push: HearthPush?

    public init(crypto: any HearthCryptoPort, mailbox: any CircleMailboxPort, now: @escaping @Sendable () -> Date = { Date() }) {
        self.crypto = crypto; self.mailbox = mailbox; self.now = now
    }

    public static func iso(_ d: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: d)
    }

    func iso(_ d: Date? = nil) -> String { Self.iso(d ?? now()) }

    public static func text(_ v: JSONValue) -> String {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(v)).flatMap { String(data: $0, encoding: .utf8) } ?? "null"
    }

    func signed(_ device: DeviceKey, _ aad: String, _ value: JSONValue) -> JSONValue {
        let m = Self.text(value)
        return .object(["m": .string(m), "s": .string(crypto.sign(device.sigPriv, HearthEnvelope.signingInput(aad, m)) ?? "")])
    }

    func verified(_ s: HearthSigned, _ aad: String, _ sigPub: String?) -> JSONValue? {
        guard let sigPub, crypto.verify(sigPub, HearthEnvelope.signingInput(aad, s.m), s.s) else { return nil }
        return HearthEnvelope.parseJSON(s.m)
    }

    func openSigned(_ key: String, _ aad: String, _ box: SealedBox) -> HearthSigned? {
        HearthEnvelope.parseSigned(try? crypto.open(key: key, aad: aad, box))
    }

    func openSignedWith(_ priv: String, _ aad: String, _ box: SealedBox) -> HearthSigned? {
        HearthEnvelope.parseSigned(try? crypto.openWith(priv: priv, aad: aad, box))
    }

    // MARK: Create (owner)

    /// A new circle on this device, with this device as its owner. Nothing is uploaded yet (announce).
    public func create(name: String, deviceName: String, transport: HearthTransport = .CLOUD) -> HearthMembership {
        let device = crypto.newDeviceKey()
        let id = crypto.keyId(device.pub)
        let keys = CircleKeys(circle: crypto.randomId(), epoch: 1, role: .owner, alertKey: crypto.newSecret(), fullKey: crypto.newSecret(),
                              owner: id, ownerSig: device.sigPub, name: name)
        var m = HearthMembership(device: device, deviceId: id, deviceName: deviceName, keys: keys)
        m.transport = transport
        m.roster = [id: MemberInfo(name: deviceName, role: .owner, pub: device.pub, sig: device.sigPub)]
        m.joinedAt = iso()
        return m
    }

    /// The owner's first uploads: the roster and the circle's name.
    public func announce(_ m: HearthMembership) async -> HearthMembership {
        let withMembers = await publish(m, .members, m.roster.mapValues { Optional($0.json) })
        return await publish(withMembers, .circle, ["name": .string(m.keys.name)])
    }

    // MARK: Pairing (owner)

    public func startInvite(_ m: HearthMembership, role: CircleRole) async -> HearthInvite? {
        guard m.keys.role == .owner, role != .owner else { return nil }
        let code = crypto.newPairCode()
        let (pairId, key) = crypto.pairKeys(code)
        let exp = iso(now().addingTimeInterval(Double(HEARTH_PAIR_TTL_MINUTES) * 60))
        let offer: JSONValue = .object(["t": "offer", "v": 1, "owner": .string(m.device.pub), "ownerSig": .string(m.keys.ownerSig),
                                        "ownerName": .string(m.deviceName), "role": .string(role.rawValue), "exp": .string(exp)])
        let aad = HearthEnvelope.pairAad(pairId, "offer")
        guard let sealed = try? crypto.seal(key: key, aad: aad, signed(m.device, aad, offer)) else { return nil }
        do { try await mailbox.put(circle: pairId, box: "hearthPair", id: "offer", sealed: sealed, v: 1, rk: nil) } catch { return nil }
        return HearthInvite(code: code, pairId: pairId, key: key, role: role, expiresAt: exp)
    }

    /// The joiner's answer, if it arrived (self-signed: it proves the signing key).
    public func readAnswer(_ m: HearthMembership, _ invite: HearthInvite) async -> PendingJoiner? {
        guard let it = await mailbox.get(circle: invite.pairId, box: "hearthPair", id: "answer") else { return nil }
        let aad = HearthEnvelope.pairAad(invite.pairId, "answer")
        guard let s = openSigned(invite.key, aad, it.box), let peek = HearthEnvelope.parseAnswer(HearthEnvelope.parseJSON(s.m)),
              let a = HearthEnvelope.parseAnswer(verified(s, aad, HearthEnvelope.str(peek["sig"]))),
              let pub = HearthEnvelope.str(a["pub"]), let sig = HearthEnvelope.str(a["sig"]), let name = HearthEnvelope.str(a["name"]) else { return nil }
        return PendingJoiner(pub: pub, sig: sig, name: name,
                             sas: crypto.sas(pairId: invite.pairId, ownerPub: m.device.pub, ownerSig: m.keys.ownerSig, joinerPub: pub, joinerSig: sig))
    }

    /// After both people said the numbers match: welcome the joiner (signed, sealed to its key).
    public func admit(_ m: HearthMembership, _ invite: HearthInvite, _ joiner: PendingJoiner) async -> HearthMembership {
        let id = crypto.keyId(joiner.pub)
        var w = m.keys.with(role: invite.role).fields
        w["t"] = "welcome"; w["v"] = 1
        let aad = HearthEnvelope.pairAad(invite.pairId, "welcome")
        guard let sealed = try? crypto.sealTo(pub: joiner.pub, aad: aad, signed(m.device, aad, .object(w))) else { return m }
        do { try await mailbox.put(circle: invite.pairId, box: "hearthPair", id: "welcome", sealed: sealed, v: 1, rk: nil) } catch { return m }
        let info = MemberInfo(name: joiner.name, role: invite.role, pub: joiner.pub, sig: joiner.sig)
        var next = m
        next.roster[id] = info
        return await publish(next, .members, [id: info.json])
    }

    public func cancelInvite(_ invite: HearthInvite) async {
        for slot in ["offer", "answer"] { await mailbox.remove(circle: invite.pairId, box: "hearthPair", id: slot) }
    }

    // MARK: Pairing (joiner)

    public func answerInvite(code: String, deviceName: String) async -> JoinResult {
        let (pairId, key) = crypto.pairKeys(code)
        guard let it = await mailbox.get(circle: pairId, box: "hearthPair", id: "offer") else { return .notFound }
        let aad = HearthEnvelope.pairAad(pairId, "offer")
        guard let s = openSigned(key, aad, it.box), let peek = HearthEnvelope.parseOffer(HearthEnvelope.parseJSON(s.m)),
              let offer = HearthEnvelope.parseOffer(verified(s, aad, HearthEnvelope.str(peek["ownerSig"]))) else { return .notFound }
        if (HearthEnvelope.str(offer["exp"]) ?? "") <= iso() { return .expired }
        let device = crypto.newDeviceKey()
        let answer: JSONValue = .object(["t": "answer", "v": 1, "pub": .string(device.pub), "sig": .string(device.sigPub), "name": .string(deviceName)])
        let answerAad = HearthEnvelope.pairAad(pairId, "answer")
        guard let sealed = try? crypto.seal(key: key, aad: answerAad, signed(device, answerAad, answer)) else { return .notFound }
        do { try await mailbox.put(circle: pairId, box: "hearthPair", id: "answer", sealed: sealed, v: 1, rk: nil) } catch { return .notFound }
        let ownerPub = HearthEnvelope.str(offer["owner"])!
        let ownerSig = HearthEnvelope.str(offer["ownerSig"])!
        return .ok(Joining(pairId: pairId, key: key, ownerPub: ownerPub, ownerSig: ownerSig, ownerName: HearthEnvelope.str(offer["ownerName"])!,
                           device: device, deviceName: deviceName,
                           sas: crypto.sas(pairId: pairId, ownerPub: ownerPub, ownerSig: ownerSig, joinerPub: device.pub, joinerSig: device.sigPub)))
    }

    /// The owner's welcome, verified under the owner key pinned from the offer.
    public func readWelcome(_ j: Joining, transport: HearthTransport = .CLOUD) async -> HearthMembership? {
        guard let it = await mailbox.get(circle: j.pairId, box: "hearthPair", id: "welcome") else { return nil }
        let aad = HearthEnvelope.pairAad(j.pairId, "welcome")
        guard let s = openSignedWith(j.device.priv, aad, it.box), let w = HearthEnvelope.parseWelcome(verified(s, aad, j.ownerSig)),
              let keys = CircleKeys(w), keys.ownerSig == j.ownerSig, keys.owner == crypto.keyId(j.ownerPub) else { return nil }
        for slot in ["offer", "answer", "welcome"] { await mailbox.remove(circle: j.pairId, box: "hearthPair", id: slot) }
        var m = HearthMembership(device: j.device, deviceId: crypto.keyId(j.device.pub), deviceName: j.deviceName, keys: keys)
        m.transport = transport
        m.joinedAt = iso()
        return m
    }

    /// The joiner changed its mind (or the numbers did not match): its answer is withdrawn.
    public func cancelJoin(_ j: Joining) async { await mailbox.remove(circle: j.pairId, box: "hearthPair", id: "answer") }

    // MARK: Shared documents

    func keyFor(_ m: HearthMembership, _ k: DocKind) -> String? { HearthEnvelope.sealedWithAlertKey(k) ? m.keys.alertKey : m.keys.fullKey }

    /// Sets fields of this device's document of one kind (nil clears one) and uploads it, signed then
    /// sealed. An unchanged value keeps its time, unless `restamp` (to win over a newer suggestion).
    public func publish(_ m: HearthMembership, _ kind: DocKind, _ fields: [String: JSONValue?], restamp: Bool = false) async -> HearthMembership {
        guard keyFor(m, kind) != nil, HearthEnvelope.canWrite(m.keys.role, kind) else { return m }
        var next = m
        var map = m.own[kind] ?? [:]
        let at = iso()
        for (k, v) in fields {
            let value = v ?? .null
            if !restamp, let cur = map[k], cur.by == m.deviceId, cur.v == value { continue }
            map[k] = HearthField(v: value, at: at, by: m.deviceId)
        }
        next.own[kind] = map
        // Until the new circle's roster is verified, changes stay local (uploaded once it is).
        if !m.awaitingRoster { await upload(next, kind) }
        return next
    }

    public func upload(_ m: HearthMembership, _ kind: DocKind) async {
        guard let key = keyFor(m, kind), let map = m.own[kind], HearthEnvelope.canWrite(m.keys.role, kind) else { return }
        let id = crypto.docId(alertKey: m.keys.alertKey, label: HearthEnvelope.docLabel(kind, m.deviceId))
        var fields: [String: JSONValue] = [:]
        for (k, f) in map { fields[k] = .object(["v": f.v, "at": .string(f.at), "by": .string(f.by)]) }
        let doc: JSONValue = .object(["t": "doc", "kind": .string(kind.rawValue), "by": .string(m.deviceId), "fields": .object(fields)])
        let aad = HearthEnvelope.docAad(m.keys.circle, id, m.keys.epoch)
        guard let sealed = try? crypto.seal(key: key, aad: aad, signed(m.device, aad, doc)) else { return }
        try? await mailbox.put(circle: m.keys.circle, box: "hearthDocs", id: id, sealed: sealed, v: m.keys.epoch, rk: nil)
    }

    /// Trusts the roster only under the pinned owner key (the owner: its own), every document under
    /// its writer's roster key.
    public func readView(_ m: HearthMembership, _ items: [MailItem]) -> CircleView {
        var opened: [(doc: CircleDoc, s: HearthSigned, aad: String)] = []
        for it in items where it.v == m.keys.epoch {
            let aad = HearthEnvelope.docAad(m.keys.circle, it.id, it.v)
            for (key, isAlert) in [(m.keys.alertKey, true), (m.keys.fullKey, false)] {
                guard let key, let s = openSigned(key, aad, it.box) else { continue }
                if let doc = HearthEnvelope.parseCircleDoc(HearthEnvelope.parseJSON(s.m)), isAlert == HearthEnvelope.sealedWithAlertKey(doc.kind),
                   it.id == crypto.docId(alertKey: m.keys.alertKey, label: HearthEnvelope.docLabel(doc.kind, doc.by)) {
                    opened.append((doc, s, aad))
                }
                break
            }
        }
        var view = CircleView()
        if m.keys.role == .owner {
            view.members = m.roster
        } else if let o = opened.first(where: { $0.doc.kind == .members && $0.doc.by == m.keys.owner }),
                  let roster = HearthEnvelope.parseCircleDoc(verified(o.s, o.aad, m.keys.ownerSig)) {
            for (id, f) in roster.fields { if let info = MemberInfo.of(f.v) { view.members[id] = info } }
        }
        func signer(_ id: String) -> String? { id == m.keys.owner ? m.keys.ownerSig : view.members[id]?.sig }
        func role(_ id: String) -> CircleRole? { id == m.keys.owner ? .owner : view.members[id]?.role }
        var byDevice: [String: [DocKind: [String: HearthField]]] = [:]
        for o in opened {
            guard let r = role(o.doc.by), HearthEnvelope.canWrite(r, o.doc.kind), HearthEnvelope.canRead(m.keys.role, o.doc.kind),
                  let doc = HearthEnvelope.parseCircleDoc(verified(o.s, o.aad, signer(o.doc.by))), doc.by == o.doc.by, doc.kind == o.doc.kind else { continue }
            byDevice[doc.by, default: [:]][doc.kind] = doc.fields
        }
        // Our own documents count as written, even before the server echoes them.
        byDevice[m.deviceId, default: [:]].merge(m.own) { $1 }
        for kind in DocKind.allCases {
            let merged = HearthLww.merge(byDevice.keys.sorted().compactMap { byDevice[$0]?[kind] })
            if !merged.isEmpty { view.merged[kind] = merged }
        }
        for (id, kinds) in byDevice {
            guard let f = kinds[.caps]?["device"], HearthEnvelope.parseCaps(f.v), let member = view.members[id], let c = f.v.objectValue,
                  c["pub"]?.stringValue == member.pub, c["canHost"] == .bool(true), member.role != .viewer else { continue }
            view.hosts[id] = HostInfo(deviceId: id, name: c["name"]!.stringValue!, pub: member.pub, sig: member.sig, at: f.at)
        }
        return view
    }

    /// The shared selection rules (owner or caregiver only, recent and not from the future).
    public func pickHost(_ v: CircleView, selfId: String) -> HostInfo? {
        let cands = v.hosts.values.compactMap { h in v.members[h.deviceId].map { HostCandidate(deviceId: h.deviceId, role: $0.role, canHost: true, at: h.at) } }
        return HearthHosts.select(cands, selfId: selfId, nowMs: now().timeIntervalSince1970 * 1000).flatMap { v.hosts[$0] }
    }

    // MARK: Rotation: revoke a member, or change a role

    /**
     New keys under a NEW circle id, signed by the owner and sealed to each remaining member in the old
     circle's key box (each with its role: a viewer never gets the full key). A removed device keeps
     nothing it can open and loses even the mailbox it knew; the old shared documents are deleted.
     A role change is the same rotation with the member kept under its new role, so a caregiver made
     a viewer can't read anything new either.
     */
    public func rotate(_ m: HearthMembership, removing removed: String?, roles: [String: CircleRole] = [:], oldItems: [MailItem]) async -> HearthMembership {
        guard m.keys.role == .owner else { return m }
        let old = m.keys.circle
        var roster = m.roster.filter { $0.key != removed }
        for (id, r) in roles where r != .owner && id != m.deviceId {
            if let i = roster[id] { roster[id] = MemberInfo(name: i.name, role: r, pub: i.pub, sig: i.sig) }
        }
        let keys = CircleKeys(circle: crypto.randomId(), epoch: m.keys.epoch + 1, role: .owner, alertKey: crypto.newSecret(), fullKey: crypto.newSecret(),
                              owner: m.keys.owner, ownerSig: m.keys.ownerSig, name: m.keys.name)
        var next = m
        next.keys = keys
        next.roster = roster
        next.own[.members] = [:]
        // The new roster goes up first, so members find a verifiable roster when they move.
        next = await publish(next, .members, roster.mapValues { Optional($0.json) })
        for kind in DocKind.allCases where kind != .members { await upload(next, kind) }
        for (id, info) in roster where id != m.deviceId {
            let docId = crypto.randomId()
            var r = keys.with(role: info.role).fields
            r["t"] = "rekey"; r["v"] = 1; r["from"] = .string(old)
            let aad = HearthEnvelope.keysAad(old, docId)
            guard let sealed = try? crypto.sealTo(pub: info.pub, aad: aad, signed(m.device, aad, .object(r))) else { continue }
            try? await mailbox.put(circle: old, box: "hearthKeys", id: docId, sealed: sealed, v: 1, rk: crypto.keyId(info.pub))
        }
        for it in oldItems { await mailbox.remove(circle: old, box: "hearthDocs", id: it.id) }
        return next
    }

    /// Moves circles only under the pinned owner key; uploads nothing until the new roster lists us.
    public func applyRekey(_ m: HearthMembership, _ items: [MailItem]) async -> HearthMembership? {
        for it in items {
            let aad = HearthEnvelope.keysAad(m.keys.circle, it.id)
            guard let s = openSignedWith(m.device.priv, aad, it.box), let r = HearthEnvelope.parseRekey(verified(s, aad, m.keys.ownerSig)),
                  let keys = CircleKeys(r), HearthEnvelope.str(r["from"]) == m.keys.circle, keys.owner == m.keys.owner,
                  keys.ownerSig == m.keys.ownerSig, keys.epoch > m.keys.epoch else { continue }
            await mailbox.remove(circle: m.keys.circle, box: "hearthKeys", id: it.id)
            var next = m
            next.keys = keys
            next.awaitingRoster = true
            return next
        }
        return nil
    }

    /// Whether the verified roster lists this device under its own keys (safe to upload again).
    public func rosterListsMe(_ m: HearthMembership, _ v: CircleView) -> Bool {
        guard let me = v.members[m.deviceId] else { return false }
        return me.pub == m.device.pub && me.sig == m.device.sigPub
    }

    /// After a verified roster lists this device: re-upload its own documents into the new circle.
    public func resumeUploads(_ m: HearthMembership) async -> HearthMembership {
        var next = m
        next.awaitingRoster = false
        for kind in DocKind.allCases { await upload(next, kind) }
        return next
    }

    /// Leaving: deletes this device's own documents.
    public func leave(_ m: HearthMembership) async {
        for kind in DocKind.allCases where m.own[kind] != nil {
            await mailbox.remove(circle: m.keys.circle, box: "hearthDocs", id: crypto.docId(alertKey: m.keys.alertKey, label: HearthEnvelope.docLabel(kind, m.deviceId)))
        }
    }

    // MARK: Relay (client)

    /// `audits`: an audit prompt per question label, from the same de-identified summary, so the
    /// host can audit its own definite answers on its device.
    public func sendRelay(_ m: HearthMembership, host: HostInfo, prompt: String, questions: [(label: String, qhash: String)],
                          audits: [(label: String, prompt: String)] = [],
                          timeout: Duration = .seconds(90), poll: Duration = .seconds(2)) async -> RelayOutcome {
        let id = crypto.randomId()
        var fields: [String: JSONValue] = [
            "t": "judge-req", "v": 1, "id": .string(id), "from": .string(m.device.pub), "name": .string(m.deviceName), "prompt": .string(prompt),
            "questions": .array(questions.map { .object(["label": .string($0.label), "qhash": .string($0.qhash)]) }), "at": .string(iso()),
        ]
        if !audits.isEmpty { fields["audits"] = .array(audits.map { .object(["label": .string($0.label), "prompt": .string($0.prompt)]) }) }
        let req: JSONValue = .object(fields)
        let aad = HearthEnvelope.inboxAad(m.keys.circle, id)
        guard let sealed = try? crypto.sealTo(pub: host.pub, aad: aad, signed(m.device, aad, req)) else { return .unavailable }
        do {
            try await mailbox.put(circle: m.keys.circle, box: "hearthInbox", id: id, sealed: sealed, v: 1, rk: crypto.keyId(host.pub), purpose: .HEARTH_RELAY_REQUEST)
        } catch { return .unavailable }
        let deadline = ContinuousClock.now + timeout
        let mine = crypto.keyId(m.device.pub)
        while ContinuousClock.now < deadline {
            if Task.isCancelled { break }
            for it in await mailbox.list(circle: m.keys.circle, box: "hearthInbox", rk: mine) {
                let raad = HearthEnvelope.inboxAad(m.keys.circle, it.id)
                guard let s = openSignedWith(m.device.priv, raad, it.box), let res = HearthEnvelope.parseResponse(verified(s, raad, host.sig)),
                      HearthEnvelope.str(res["id"]) == id else { continue }
                await mailbox.remove(circle: m.keys.circle, box: "hearthInbox", id: it.id)
                switch HearthEnvelope.str(res["status"]) {
                case "OK":
                    let audits = res["audits"]?.objectValue.map { o in o.compactMapValues { HearthEnvelope.str($0) } }
                    return .ok(HearthEnvelope.str(res["text"]) ?? "", audits: audits)
                case "DECLINED": return .declined
                default: return .unavailable
                }
            }
            try? await Task.sleep(for: poll)
        }
        await mailbox.remove(circle: m.keys.circle, box: "hearthInbox", id: id)
        return .timeout
    }

    // MARK: Relay (host)

    /// The host's audit: a reading per definite answer; one that fails or runs long is left out (fails closed).
    static func relayAudits(_ text: String, _ prompts: [(label: String, prompt: String)], _ audit: @Sendable (String) async throws -> String) async -> [String: String] {
        let definite = Set(HearthEnvelope.relayAuditLabels(text))
        var out: [String: String] = [:]
        for (label, prompt) in prompts where definite.contains(label) {
            guard let r = try? await audit(prompt), r.count <= HearthEnvelope.maxAuditReplyChars else { continue }
            out[label] = r
        }
        return out
    }

    /**
     The requests addressed to this device. One is kept only when a roster member signed it with the
     key that also receives the answer; one from a device not (yet) in the verified roster is left
     for later (the TTL deletes it otherwise); anything else is deleted unread. Answers are left for
     the waiting sendRelay.
     */
    public func readInbox(_ m: HearthMembership, _ items: [MailItem], members: [String: MemberInfo]) async -> [RelayRequest] {
        var out: [RelayRequest] = []
        for it in items {
            let aad = HearthEnvelope.inboxAad(m.keys.circle, it.id)
            guard let s = openSignedWith(m.device.priv, aad, it.box) else { continue }
            let raw = HearthEnvelope.parseJSON(s.m)
            if HearthEnvelope.parseResponse(raw) != nil { continue }
            let peek = HearthEnvelope.parseRequest(raw)
            let sender = peek.flatMap { p in members.values.first { $0.pub == HearthEnvelope.str(p["from"]) } }
            if peek != nil && sender == nil { continue }
            guard let sender, let r = HearthEnvelope.parseRequest(verified(s, aad, sender.sig)), HearthEnvelope.str(r["id"]) == it.id else {
                await mailbox.remove(circle: m.keys.circle, box: "hearthInbox", id: it.id)
                continue
            }
            out.append(RelayRequest(id: it.id, from: HearthEnvelope.str(r["from"])!, name: HearthEnvelope.str(r["name"])!, prompt: HearthEnvelope.str(r["prompt"])!,
                                    questions: (r["questions"]?.arrayValue ?? []).map { ($0["label"]!.stringValue!, $0["qhash"]!.stringValue!) },
                                    at: HearthEnvelope.str(r["at"])!,
                                    audits: (r["audits"]?.arrayValue ?? []).map { ($0["label"]!.stringValue!, $0["prompt"]!.stringValue!) }))
        }
        return out
    }

    /// Answers one request: OK runs `model` on this device only; any failure becomes UNAVAILABLE.
    /// With `audit` and a request that carries audit prompts, each question this device answered
    /// definitely is asked again with its audit prompt, on this device only, and the readings go back.
    public func answerRelay(_ m: HearthMembership, _ req: RelayRequest, status asked: RelayStatus,
                            audit: (@Sendable (String) async throws -> String)? = nil,
                            model: @Sendable (RelayRequest) async throws -> String) async -> RelayStatus {
        var status: RelayStatus = asked == .TIMEOUT ? .UNAVAILABLE : asked
        var text: String?
        if status == .OK {
            do { text = try await model(req) } catch { status = .UNAVAILABLE }
            if let t = text, t.count > 4_000 { text = nil; status = .UNAVAILABLE }
        }
        var res: [String: JSONValue] = ["t": "judge-res", "v": 1, "id": .string(req.id), "status": .string(status.rawValue)]
        if status == .OK, let text { res["text"] = .string(text) }
        if status == .OK, let text, let audit, !req.audits.isEmpty {
            res["audits"] = .object(await Self.relayAudits(text, req.audits, audit).mapValues(JSONValue.string))
        }
        let id = crypto.randomId()
        let aad = HearthEnvelope.inboxAad(m.keys.circle, id)
        if let sealed = try? crypto.sealTo(pub: req.from, aad: aad, signed(m.device, aad, .object(res))) {
            try? await mailbox.put(circle: m.keys.circle, box: "hearthInbox", id: id, sealed: sealed, v: 1, rk: crypto.keyId(req.from), purpose: .HEARTH_RELAY_SERVE)
        }
        // A request is stored under its own id: answered, it is deleted.
        await mailbox.remove(circle: m.keys.circle, box: "hearthInbox", id: req.id)
        return status
    }

    // MARK: Alerts

    /// The integration point for Daily Pulse's red flag: a generic alert, quiet on the lock screen.
    public func publishAlert(_ m: HearthMembership, kind: String, messageKey: String, params: [String: String]) async -> HearthMembership? {
        guard m.keys.role != .viewer, HearthEnvelope.alertMessageKeys.contains(messageKey) else { return nil }
        let alert: JSONValue = .object(["kind": .string(kind), "key": .string(messageKey),
                                        "params": .object(params.mapValues { .string($0) }), "at": .string(iso())])
        let next = await publish(m, .alerts, [String(crypto.randomId().prefix(16)): alert])
        if let push { await push.ping(next) }
        return next
    }

    /// The ladder rung for one judge call on this device.
    public static func rung(deviceReady: Bool, familyAllowed: Bool, host: HostInfo?, cloudConsent: Bool, cloudAllowed: Bool) -> JudgeRung {
        Ladder.choose(LadderInput(deviceReady: deviceReady, familyAllowed: familyAllowed, familyHostReady: host != nil,
                                  cloudConsent: cloudConsent, cloudAllowed: cloudAllowed)).rung
    }
}
