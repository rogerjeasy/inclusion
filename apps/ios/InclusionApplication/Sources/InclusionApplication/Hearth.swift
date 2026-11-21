// Hearth (PRV-14) on iOS: joining a family circle, its encrypted sync and alerts, and the relay
// client, format hearth-1 (the same as apps/web/src/application/hearth). Every message is signed
// by its writer; the roster must verify under the owner key pinned at pairing, rekeys too; relays
// go only to the roster key of an owner or caregiver host. iOS joins circles (it does not host:
// Foundation Models is not reachable through Firebase AI Logic as a relay host today).
import Foundation
import InclusionDomain

// MARK: - Ports

public struct DeviceKey: Sendable, Equatable {
    public let pub: String, priv: String, sigPub: String, sigPriv: String
    public init(pub: String, priv: String, sigPub: String, sigPriv: String) {
        self.pub = pub; self.priv = priv; self.sigPub = sigPub; self.sigPriv = sigPriv
    }
}

public struct SealedBox: Sendable {
    public let ct: Data, iv: Data
    public init(ct: Data, iv: Data) { self.ct = ct; self.iv = iv }
}

public protocol HearthCryptoPort: Sendable {
    func newDeviceKey() -> DeviceKey
    func keyId(_ pub: String) -> String
    func randomId() -> String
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

public protocol CircleMailboxPort: Sendable {
    func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?) async throws
    func get(circle: String, box: String, id: String) async -> MailItem?
    func list(circle: String, box: String, rk: String?) async -> [MailItem]
    func remove(circle: String, box: String, id: String) async
}

// MARK: - State

public struct CircleKeys: Sendable, Equatable {
    public let circle: String, epoch: Int, role: CircleRole, alertKey: String, fullKey: String?, owner: String, ownerSig: String, name: String
    public init?(_ o: [String: JSONValue]) {
        guard let c = HearthEnvelope.str(o["circle"]), let e = HearthEnvelope.int(o["epoch"]),
              let r = CircleRole(rawValue: HearthEnvelope.str(o["role"]) ?? ""), let a = HearthEnvelope.str(o["alertKey"]),
              let ow = HearthEnvelope.str(o["owner"]), let os = HearthEnvelope.str(o["ownerSig"]), let n = HearthEnvelope.str(o["name"]) else { return nil }
        circle = c; epoch = e; role = r; alertKey = a; fullKey = HearthEnvelope.str(o["fullKey"]); owner = ow; ownerSig = os; name = n
    }
}

public struct MemberInfo: Sendable, Equatable { public let name: String, role: CircleRole, pub: String, sig: String }

public struct HearthMembership: Sendable {
    public var device: DeviceKey
    public var deviceId: String
    public var deviceName: String
    public var keys: CircleKeys
    public var own: [DocKind: [String: HearthField]] = [:]
    public var familyRelay = true
    public var awaitingRoster = false

    public init(device: DeviceKey, deviceId: String, deviceName: String, keys: CircleKeys) {
        self.device = device; self.deviceId = deviceId; self.deviceName = deviceName; self.keys = keys
    }
}

public struct HostInfo: Sendable, Equatable { public let deviceId: String, name: String, pub: String, sig: String, at: String }

public struct CircleView: Sendable {
    public var members: [String: MemberInfo] = [:]
    public var hosts: [String: HostInfo] = [:]
    public var merged: [DocKind: [String: HearthField]] = [:]
    public init() {}
}

public struct Joining: Sendable {
    public let pairId: String, key: String, ownerPub: String, ownerSig: String, device: DeviceKey, deviceName: String, sas: String
}

public enum JoinResult: Sendable { case ok(Joining), notFound, expired }
public enum RelayOutcome: Sendable, Equatable { case ok(String), timeout, declined, unavailable }

// MARK: - Protocol

public struct HearthCircle: Sendable {
    let crypto: any HearthCryptoPort
    let mailbox: any CircleMailboxPort
    let now: @Sendable () -> Date

    public init(crypto: any HearthCryptoPort, mailbox: any CircleMailboxPort, now: @escaping @Sendable () -> Date = { Date() }) {
        self.crypto = crypto; self.mailbox = mailbox; self.now = now
    }

    func iso(_ d: Date? = nil) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: d ?? now())
    }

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
        try? await mailbox.put(circle: pairId, box: "hearthPair", id: "answer", sealed: sealed, v: 1, rk: nil)
        let ownerPub = HearthEnvelope.str(offer["owner"])!
        let ownerSig = HearthEnvelope.str(offer["ownerSig"])!
        return .ok(Joining(pairId: pairId, key: key, ownerPub: ownerPub, ownerSig: ownerSig, device: device, deviceName: deviceName,
                           sas: crypto.sas(pairId: pairId, ownerPub: ownerPub, ownerSig: ownerSig, joinerPub: device.pub, joinerSig: device.sigPub)))
    }

    /// The owner's welcome, verified under the owner key pinned from the offer.
    public func readWelcome(_ j: Joining) async -> HearthMembership? {
        guard let it = await mailbox.get(circle: j.pairId, box: "hearthPair", id: "welcome") else { return nil }
        let aad = HearthEnvelope.pairAad(j.pairId, "welcome")
        guard let s = openSignedWith(j.device.priv, aad, it.box), let w = HearthEnvelope.parseWelcome(verified(s, aad, j.ownerSig)),
              let keys = CircleKeys(w), keys.ownerSig == j.ownerSig, keys.owner == crypto.keyId(j.ownerPub) else { return nil }
        for slot in ["offer", "answer", "welcome"] { await mailbox.remove(circle: j.pairId, box: "hearthPair", id: slot) }
        return HearthMembership(device: j.device, deviceId: crypto.keyId(j.device.pub), deviceName: j.deviceName, keys: keys)
    }

    // MARK: Shared documents

    func keyFor(_ m: HearthMembership, _ k: DocKind) -> String? { HearthEnvelope.sealedWithAlertKey(k) ? m.keys.alertKey : m.keys.fullKey }

    public func publish(_ m: HearthMembership, _ kind: DocKind, _ fields: [String: JSONValue?]) async -> HearthMembership {
        guard keyFor(m, kind) != nil, HearthEnvelope.canWrite(m.keys.role, kind) else { return m }
        var next = m
        var map = m.own[kind] ?? [:]
        let at = iso()
        for (k, v) in fields {
            let value = v ?? .null
            if let cur = map[k], cur.by == m.deviceId, cur.v == value { continue }
            map[k] = HearthField(v: value, at: at, by: m.deviceId)
        }
        next.own[kind] = map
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

    /// Trusts the roster only under the pinned owner key, every document under its writer's roster key.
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
        if let o = opened.first(where: { $0.doc.kind == .members && $0.doc.by == m.keys.owner }),
           let roster = HearthEnvelope.parseCircleDoc(verified(o.s, o.aad, m.keys.ownerSig)) {
            for (id, f) in roster.fields where HearthEnvelope.parseMember(f.v) {
                let mo = f.v.objectValue!
                view.members[id] = MemberInfo(name: mo["name"]!.stringValue!, role: CircleRole(rawValue: mo["role"]!.stringValue!)!,
                                              pub: mo["pub"]!.stringValue!, sig: mo["sig"]!.stringValue!)
            }
        }
        func signer(_ id: String) -> String? { id == m.keys.owner ? m.keys.ownerSig : view.members[id]?.sig }
        func role(_ id: String) -> CircleRole? { id == m.keys.owner ? .owner : view.members[id]?.role }
        var byDevice: [String: [DocKind: [String: HearthField]]] = [:]
        for o in opened {
            guard let r = role(o.doc.by), HearthEnvelope.canWrite(r, o.doc.kind), HearthEnvelope.canRead(m.keys.role, o.doc.kind),
                  let doc = HearthEnvelope.parseCircleDoc(verified(o.s, o.aad, signer(o.doc.by))), doc.by == o.doc.by, doc.kind == o.doc.kind else { continue }
            byDevice[doc.by, default: [:]][doc.kind] = doc.fields
        }
        byDevice[m.deviceId, default: [:]].merge(m.own) { $1 }
        for kind in DocKind.allCases {
            let merged = HearthLww.merge(byDevice.values.compactMap { $0[kind] })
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

    // MARK: Rotation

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

    // MARK: Relay (client) and alerts

    public func sendRelay(_ m: HearthMembership, host: HostInfo, prompt: String, questions: [(label: String, qhash: String)],
                          timeout: Duration = .seconds(90), poll: Duration = .seconds(2)) async -> RelayOutcome {
        let id = crypto.randomId()
        let req: JSONValue = .object([
            "t": "judge-req", "v": 1, "id": .string(id), "from": .string(m.device.pub), "name": .string(m.deviceName), "prompt": .string(prompt),
            "questions": .array(questions.map { .object(["label": .string($0.label), "qhash": .string($0.qhash)]) }), "at": .string(iso()),
        ])
        let aad = HearthEnvelope.inboxAad(m.keys.circle, id)
        guard let sealed = try? crypto.sealTo(pub: host.pub, aad: aad, signed(m.device, aad, req)) else { return .unavailable }
        do { try await mailbox.put(circle: m.keys.circle, box: "hearthInbox", id: id, sealed: sealed, v: 1, rk: crypto.keyId(host.pub)) } catch { return .unavailable }
        let deadline = ContinuousClock.now + timeout
        let mine = crypto.keyId(m.device.pub)
        while ContinuousClock.now < deadline {
            for it in await mailbox.list(circle: m.keys.circle, box: "hearthInbox", rk: mine) {
                let raad = HearthEnvelope.inboxAad(m.keys.circle, it.id)
                guard let s = openSignedWith(m.device.priv, raad, it.box), let res = HearthEnvelope.parseResponse(verified(s, raad, host.sig)),
                      HearthEnvelope.str(res["id"]) == id else { continue }
                await mailbox.remove(circle: m.keys.circle, box: "hearthInbox", id: it.id)
                switch HearthEnvelope.str(res["status"]) {
                case "OK": return .ok(HearthEnvelope.str(res["text"]) ?? "")
                case "DECLINED": return .declined
                default: return .unavailable
                }
            }
            try? await Task.sleep(for: poll)
        }
        await mailbox.remove(circle: m.keys.circle, box: "hearthInbox", id: id)
        return .timeout
    }

    /// The integration point for Daily Pulse's red flag: a generic alert, quiet on the lock screen.
    public func publishAlert(_ m: HearthMembership, kind: String, messageKey: String, params: [String: String]) async -> HearthMembership? {
        guard m.keys.role != .viewer, HearthEnvelope.alertMessageKeys.contains(messageKey) else { return nil }
        let alert: JSONValue = .object(["kind": .string(kind), "key": .string(messageKey),
                                        "params": .object(params.mapValues { .string($0) }), "at": .string(iso())])
        return await publish(m, .alerts, [String(crypto.randomId().prefix(16)): alert])
    }

    /// The ladder rung for one judge call on this device.
    public static func rung(deviceReady: Bool, familyAllowed: Bool, host: HostInfo?, cloudConsent: Bool, cloudAllowed: Bool) -> JudgeRung {
        Ladder.choose(LadderInput(deviceReady: deviceReady, familyAllowed: familyAllowed, familyHostReady: host != nil,
                                  cloudConsent: cloudConsent, cloudAllowed: cloudAllowed)).rung
    }
}
