// Hearth push on iOS: the shared formats (packages/conformance/hearth/push.json, which the web,
// Android and the hearthPing function check too), then HearthPush with fakes: status, enabling,
// a signed ping per alert from HearthCircle.publishAlert, removal on leave.
import Foundation
import InclusionApplication
import InclusionDomain
import Testing
@testable import InclusionInfra

private func pushVectors() throws -> InclusionDomain.JSONValue {
    var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    while !FileManager.default.fileExists(atPath: dir.appendingPathComponent("packages/conformance/hearth").path) { dir.deleteLastPathComponent() }
    return try InclusionDomain.JSONValue.parse(String(contentsOf: dir.appendingPathComponent("packages/conformance/hearth/push.json"), encoding: .utf8))
}

private final class FakePush: PushMessagingPort, HearthPushStorePort, PushSwitchPort, @unchecked Sendable {
    private let lock = NSLock()
    private var _permission: PushPermission
    private var _on = false
    private(set) var auth: [PushCircle] = []
    private(set) var registered: [PushCircle] = []
    private(set) var unregistered: [PushCircle] = []
    private(set) var pings: [PushCircle] = []
    var answer: PushPermission = .granted

    init(_ p: PushPermission) { _permission = p }
    func setPermission(_ p: PushPermission) { lock.withLock { _permission = p } }

    func permission() async -> PushPermission { lock.withLock { _permission } }
    func requestPermission() async -> PushPermission {
        lock.withLock { if _permission == .notDetermined { _permission = answer }; return _permission }
    }
    func token() async -> String? { await permission() == .granted ? "fcm-token_0123456789:abcdef" : nil }
    func ensureAuth(_ c: PushCircle) async { lock.withLock { auth.append(c) } }
    func register(_ c: PushCircle, token: String) async throws { lock.withLock { registered.append(c) } }
    func unregister(_ c: PushCircle) async { lock.withLock { unregistered.append(c) } }
    func ping(_ c: PushCircle, id: String) async throws { lock.withLock { pings.append(c) } }
    func isOn() -> Bool { lock.withLock { _on } }
    func set(_ on: Bool) { lock.withLock { _on = on } }
}

@Suite struct HearthPushTests {
    let c = HearthCrypto()

    func member() throws -> HearthMembership {
        let owner = c.newDeviceKey()
        let device = c.newDeviceKey()
        let keys: [String: InclusionDomain.JSONValue] = [
            "t": "welcome", "v": 1, "circle": .string(c.randomId()), "epoch": 1, "role": "caregiver",
            "alertKey": .string(Sealing.b64url(Sealing.random(32))), "owner": .string(c.keyId(owner.pub)), "ownerSig": .string(owner.sigPub),
            "name": "Rosa", "fullKey": .string(Sealing.b64url(Sealing.random(32))),
        ]
        return HearthMembership(device: device, deviceId: c.keyId(device.pub), deviceName: "Ana", keys: try #require(CircleKeys(keys)))
    }

    @Test func derivesThePushAuthKeySlotAndMacsTheWebAndServerDerive() throws {
        let v = try pushVectors()
        let key = HearthPushCrypto.pushAuthKey(alertKey: v["alertKey"]!.stringValue!)
        #expect(key == v["pushAuthKey"]!.stringValue)
        let slot = v["slot"]!.stringValue!
        #expect(c.docId(alertKey: v["alertKey"]!.stringValue!, label: v["slotLabel"]!.stringValue!) == slot)
        let r = v["registration"]!
        #expect(HearthPushCrypto.tokenHash(r["token"]!.stringValue!) == r["tokenHash"]!.stringValue)
        let regTs = Int64(r["ts"]!.finiteNumber!)
        #expect(HearthPushCrypto.registrationMac(key: key, slot: slot, token: r["token"]!.stringValue!, ts: regTs) == r["mac"]!.stringValue)
        for p in v["pings"]!.arrayValue! {
            #expect(HearthPushCrypto.pingMac(key: key, pingId: p["pingId"]!.stringValue!, slot: slot, ts: Int64(p["ts"]!.finiteNumber!)) == p["mac"]!.stringValue)
        }
    }

    @Test func statusFollowsPermissionAndTheSwitchAndEnablingRegisters() async throws {
        let f = FakePush(.notDetermined)
        f.answer = .denied
        let push = HearthPush(crypto: c, services: HearthPushServices(messaging: f, store: f, toggle: f))
        let m = try member()
        #expect(await push.status() == .off)
        #expect(await push.enable(m) == .blocked)
        f.setPermission(.notDetermined)
        f.answer = .granted
        #expect(await push.enable(m) == .on)
        #expect(await push.status() == .on)
        let pc = push.circle(m)
        #expect(pc.slot == c.docId(alertKey: m.keys.alertKey, label: "hearth-push:\(m.deviceId)"))
        #expect(f.registered == [pc] && f.auth == [pc])
        f.setPermission(.denied)
        #expect(await push.status() == .blocked)
        await push.disable(m)
        #expect(f.unregistered == [pc])
        #expect(await push.status() == .off)
    }

    @Test func syncRegistersOncePerStartOnlyWhilePushIsOn() async throws {
        let f = FakePush(.granted)
        let push = HearthPush(crypto: c, services: HearthPushServices(messaging: f, store: f, toggle: f))
        let m = try member()
        await push.sync(m)
        #expect(f.registered.isEmpty)
        f.set(true)
        await push.sync(m)
        await push.sync(m)
        #expect(f.registered.count == 1)
        await push.tokenChanged()
        await push.sync(m)
        #expect(f.registered.count == 2)
    }

    @Test func publishAlertWritesOneSignedPing() async throws {
        let f = FakePush(.granted)
        let push = HearthPush(crypto: c, services: HearthPushServices(messaging: f, store: f, toggle: f))
        var circle = HearthCircle(crypto: c, mailbox: MemoryMailbox())
        circle.push = push
        let m = try member()
        let next = await circle.publishAlert(m, kind: "TEST", messageKey: "hearth.alertMsg.test", params: ["name": "Rosa"])
        #expect(next != nil)
        #expect(f.pings == [push.circle(m)])
        await push.forget(m)
        #expect(f.unregistered == [push.circle(m)])
    }
}
