// Hearth on iOS: the shared crypto vectors (what the web sealed and signed, CryptoKit opens and
// verifies), then the circle client over a memory mailbox: an owner-signed roster is trusted, a
// forged one or a forged rekey is not, and a viewer never hosts.
import Foundation
import InclusionApplication
import InclusionDomain
import Testing
@testable import InclusionInfra

private func vectors() throws -> InclusionDomain.JSONValue {
    var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    while !FileManager.default.fileExists(atPath: dir.appendingPathComponent("packages/conformance/hearth").path) { dir.deleteLastPathComponent() }
    return try InclusionDomain.JSONValue.parse(String(contentsOf: dir.appendingPathComponent("packages/conformance/hearth/crypto.json"), encoding: .utf8))
}

private func jwkText(_ v: InclusionDomain.JSONValue) -> String {
    let e = JSONEncoder()
    e.outputFormatting = [.sortedKeys]
    return String(decoding: try! e.encode(v), as: UTF8.self)
}

@Suite struct HearthCryptoTests {
    let c = HearthCrypto()

    @Test func derivesWhatTheWebDerives() throws {
        let v = try vectors()
        let pk = v["pairKeys"]!
        let got = c.pairKeys(pk["code"]!.stringValue!)
        #expect(got.pairId == pk["pairId"]!.stringValue && got.key == pk["key"]!.stringValue)
        #expect(c.keyId(v["keyId"]!["pub"]!.stringValue!) == v["keyId"]!["keyId"]!.stringValue)
        let s = v["sas"]!
        #expect(c.sas(pairId: s["pairId"]!.stringValue!, ownerPub: s["owner"]!["pub"]!.stringValue!, ownerSig: s["owner"]!["sig"]!.stringValue!,
                      joinerPub: s["joiner"]!["pub"]!.stringValue!, joinerSig: s["joiner"]!["sig"]!.stringValue!) == s["sas"]!.stringValue)
        #expect(c.docId(alertKey: v["docId"]!["alertKey"]!.stringValue!, label: v["docId"]!["label"]!.stringValue!) == v["docId"]!["docId"]!.stringValue)
    }

    @Test func opensTheWebsBoxesAndChecksItsSignatures() throws {
        let v = try vectors()
        let seal = v["seal"]!
        let box = SealedBox(ct: Sealing.fromB64url(seal["ct"]!.stringValue!)!, iv: Sealing.fromB64url(seal["iv"]!.stringValue!)!)
        #expect(try c.open(key: seal["key"]!.stringValue!, aad: seal["aad"]!.stringValue!, box) == seal["plaintext"])
        let to = v["sealTo"]!
        let box2 = SealedBox(ct: Sealing.fromB64url(to["ct"]!.stringValue!)!, iv: Sealing.fromB64url(to["iv"]!.stringValue!)!)
        #expect(try c.openWith(priv: jwkText(to["recipientPrivateJwk"]!), aad: to["aad"]!.stringValue!, box2) == to["plaintext"])
        for sig in v["signatures"]?.arrayValue ?? [] {
            let ok = c.verify(sig["sigPub"]!.stringValue!, HearthEnvelope.signingInput(sig["aad"]!.stringValue!, sig["m"]!.stringValue!), sig["s"]!.stringValue!)
            #expect(ok == (sig["valid"] == .bool(true)), "\(sig["name"]?.stringValue ?? "")")
        }
    }

    @Test func roundTripsItsOwnBoxesAndSignatures() throws {
        let k = c.newDeviceKey()
        #expect(try c.openWith(priv: k.priv, aad: "a", try c.sealTo(pub: k.pub, aad: "a", "hi")) == "hi")
        let s = try #require(c.sign(k.sigPriv, "text"))
        #expect(s.count == 86 && c.verify(k.sigPub, "text", s) && !c.verify(k.sigPub, "other", s))
    }
}

@Suite struct HearthCircleTests {
    let c = HearthCrypto()

    /// An owner and a joined member, built by hand the way the web owner would write them.
    func setup(memberRole: CircleRole) async throws -> (HearthCircle, MemoryMailbox, owner: DeviceKey, ownerId: String, member: HearthMembership, keys: [String: InclusionDomain.JSONValue]) {
        let mailbox = MemoryMailbox()
        let circle = HearthCircle(crypto: c, mailbox: mailbox)
        let owner = c.newDeviceKey()
        let ownerId = c.keyId(owner.pub)
        let device = c.newDeviceKey()
        let keys: [String: InclusionDomain.JSONValue] = [
            "t": "welcome", "v": 1, "circle": .string(c.randomId()), "epoch": 1, "role": .string(memberRole.rawValue),
            "alertKey": .string(Sealing.b64url(Sealing.random(32))), "owner": .string(ownerId), "ownerSig": .string(owner.sigPub), "name": "Rosa",
        ].merging(memberRole == .viewer ? [:] : ["fullKey": .string(Sealing.b64url(Sealing.random(32)))]) { $1 }
        let m = HearthMembership(device: device, deviceId: c.keyId(device.pub), deviceName: "Ana", keys: try #require(CircleKeys(keys)))
        return (circle, mailbox, owner, ownerId, m, keys)
    }

    func put(_ mailbox: MemoryMailbox, _ m: HearthMembership, kind: DocKind, by: String, signer: DeviceKey, fields: [String: InclusionDomain.JSONValue]) async throws {
        let id = c.docId(alertKey: m.keys.alertKey, label: HearthEnvelope.docLabel(kind, by))
        let aad = HearthEnvelope.docAad(m.keys.circle, id, 1)
        let doc: InclusionDomain.JSONValue = .object(["t": "doc", "kind": .string(kind.rawValue), "by": .string(by), "fields": .object(fields)])
        let text = HearthCircle.text(doc)
        let signed: InclusionDomain.JSONValue = .object(["m": .string(text), "s": .string(c.sign(signer.sigPriv, HearthEnvelope.signingInput(aad, text))!)])
        let key = HearthEnvelope.sealedWithAlertKey(kind) ? m.keys.alertKey : m.keys.fullKey!
        try await mailbox.put(circle: m.keys.circle, box: "hearthDocs", id: id, sealed: try c.seal(key: key, aad: aad, signed), v: 1, rk: nil)
    }

    func field(_ v: InclusionDomain.JSONValue, _ by: String, at: String = "2026-11-21T10:00:00.000Z") -> InclusionDomain.JSONValue { .object(["v": v, "at": .string(at), "by": .string(by)]) }

    @Test func trustsOnlyTheOwnerSignedRoster() async throws {
        let (circle, mailbox, owner, ownerId, m, _) = try await setup(memberRole: .caregiver)
        let member: InclusionDomain.JSONValue = .object(["name": "Ana", "role": "caregiver", "pub": .string(m.device.pub), "sig": .string(m.device.sigPub)])
        try await put(mailbox, m, kind: .members, by: ownerId, signer: owner, fields: [m.deviceId: field(member, ownerId)])
        try await put(mailbox, m, kind: .facts, by: ownerId, signer: owner, fields: ["ecog": field(.object(["value": 1]), ownerId)])
        let view = circle.readView(m, await mailbox.list(circle: m.keys.circle, box: "hearthDocs", rk: nil))
        #expect(view.members[m.deviceId]?.role == .caregiver)
        #expect(view.merged[.facts]?["ecog"]?.v == .object(["value": 1]))
        // The same roster signed by the member itself (not the pinned owner) is refused.
        try await put(mailbox, m, kind: .members, by: ownerId, signer: m.device, fields: [m.deviceId: field(member, ownerId)])
        let forged = circle.readView(m, await mailbox.list(circle: m.keys.circle, box: "hearthDocs", rk: nil))
        #expect(forged.members.isEmpty)
    }

    @Test func refusesARekeyNotSignedByThePinnedOwner() async throws {
        let (circle, _, owner, _, m, keys) = try await setup(memberRole: .caregiver)
        var rekey = keys
        rekey["t"] = "rekey"; rekey["from"] = .string(m.keys.circle); rekey["circle"] = .string(c.randomId()); rekey["epoch"] = 2
        let id = c.randomId()
        let aad = HearthEnvelope.keysAad(m.keys.circle, id)
        let text = HearthCircle.text(.object(rekey))
        func item(_ signer: DeviceKey) throws -> MailItem {
            let s: InclusionDomain.JSONValue = .object(["m": .string(text), "s": .string(c.sign(signer.sigPriv, HearthEnvelope.signingInput(aad, text))!)])
            return MailItem(id: id, box: try c.sealTo(pub: m.device.pub, aad: aad, s), v: 1)
        }
        #expect(await circle.applyRekey(m, [try item(c.newDeviceKey())]) == nil)
        let moved = await circle.applyRekey(m, [try item(owner)])
        #expect(moved?.keys.epoch == 2 && moved?.awaitingRoster == true)
    }

    @Test func aViewerNeverHosts() async throws {
        let (circle, mailbox, owner, ownerId, m, _) = try await setup(memberRole: .caregiver)
        let viewer = c.newDeviceKey()
        let viewerId = c.keyId(viewer.pub)
        let roster: [String: InclusionDomain.JSONValue] = [
            viewerId: field(.object(["name": "Dad", "role": "viewer", "pub": .string(viewer.pub), "sig": .string(viewer.sigPub)]), ownerId),
        ]
        try await put(mailbox, m, kind: .members, by: ownerId, signer: owner, fields: roster)
        let now = ISO8601DateFormatter().string(from: Date()).replacingOccurrences(of: "Z", with: ".000Z")
        try await put(mailbox, m, kind: .caps, by: viewerId, signer: viewer, fields: [
            "device": field(.object(["name": "Dad", "pub": .string(viewer.pub), "canHost": true, "autoServe": true]), viewerId, at: now),
        ])
        let view = circle.readView(m, await mailbox.list(circle: m.keys.circle, box: "hearthDocs", rk: nil))
        #expect(view.members[viewerId]?.role == .viewer)
        #expect(circle.pickHost(view, selfId: m.deviceId) == nil)
    }
}
