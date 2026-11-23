// Hearth content-free push on iOS, the same protocol as web and Android (apps/web/src/application/
// hearth/push.ts): this device's Cloud Messaging token goes into its circle under a slot only
// members can derive (HMAC of the device id under the alert key), signed with the circle's push-auth
// key (HKDF of the alert key, registered once per circle). Raising an alert writes a signed ping and
// nothing else; the hearthPing function sends every other device the same generic alert, whose text
// iOS takes from the app's string catalog (hearthPush_title, hearthPush_body). The app then reads
// and decrypts the change from the mailbox. Formats: packages/conformance/hearth/push.json.
import Foundation

public enum PushPermission: Sendable { case granted, denied, notDetermined, unsupported }
public enum PushStatus: Sendable { case unavailable, blocked, off, on }
public enum PushEnableResult: Sendable { case on, blocked, failed }

/// One device's place in one circle, for the push adapter (which derives the push-auth key).
public struct PushCircle: Sendable, Equatable {
    public let circle: String, alertKey: String, slot: String
    public init(circle: String, alertKey: String, slot: String) { self.circle = circle; self.alertKey = alertKey; self.slot = slot }
}

public protocol PushMessagingPort: Sendable {
    func permission() async -> PushPermission
    /// Asks for alert permission (UNUserNotificationCenter) when it was never asked.
    func requestPermission() async -> PushPermission
    /// This device's Cloud Messaging token (after APNs registration), or nil; on the ledger.
    func token() async -> String?
}

public protocol HearthPushStorePort: Sendable {
    /// circles/{circle}/hearthPushAuth/key = { key, at }, once per circle (create-only).
    func ensureAuth(_ c: PushCircle) async
    /// circles/{circle}/hearthPush/{slot} = { token, ts, mac, updatedAt, expireAt }.
    func register(_ c: PushCircle, token: String) async throws
    func unregister(_ c: PushCircle) async
    /// circles/{circle}/hearthPing/{id} = { slot, ts, mac, at, expireAt }.
    func ping(_ c: PushCircle, id: String) async throws
}

/// The device-wide "alerts when the app is closed" switch (a preference, not health data).
public protocol PushSwitchPort: Sendable {
    func isOn() -> Bool
    func set(_ on: Bool)
}

public struct HearthPushServices: Sendable {
    public let messaging: any PushMessagingPort
    public let store: any HearthPushStorePort
    public let toggle: any PushSwitchPort
    public init(messaging: any PushMessagingPort, store: any HearthPushStorePort, toggle: any PushSwitchPort) {
        self.messaging = messaging; self.store = store; self.toggle = toggle
    }
}

/// Registration, refresh, pings and removal for the open circle (optional on HearthCircle).
public actor HearthPush {
    private let crypto: any HearthCryptoPort
    private let services: HearthPushServices
    /// Circle and slot pairs registered since the app started: one refresh each per start.
    private var refreshed = Set<String>()

    public init(crypto: any HearthCryptoPort, services: HearthPushServices) { self.crypto = crypto; self.services = services }

    public nonisolated func circle(_ m: HearthMembership) -> PushCircle {
        PushCircle(circle: m.keys.circle, alertKey: m.keys.alertKey, slot: crypto.docId(alertKey: m.keys.alertKey, label: "hearth-push:\(m.deviceId)"))
    }

    public var isOn: Bool { services.toggle.isOn() }

    public func status() async -> PushStatus {
        switch await services.messaging.permission() {
        case .unsupported: .unavailable
        case .denied: isOn ? .blocked : .off
        case .notDetermined: .off
        case .granted: isOn ? .on : .off
        }
    }

    /// On opening a circle (and after a rekey): register once per app start while push is on.
    public func sync(_ m: HearthMembership) async {
        guard isOn else { return }
        let c = circle(m)
        guard refreshed.insert("\(c.circle):\(c.slot)").inserted else { return }
        guard await services.messaging.permission() == .granted else { await services.store.unregister(c); return }
        guard let token = await services.messaging.token() else { return }
        await services.store.ensureAuth(c)
        try? await services.store.register(c, token: token)
    }

    /// A new FCM token: register again on the next sync.
    public func tokenChanged() { refreshed.removeAll() }

    public func enable(_ m: HearthMembership?) async -> PushEnableResult {
        guard await services.messaging.requestPermission() == .granted else { return .blocked }
        guard let token = await services.messaging.token() else { return .failed }
        services.toggle.set(true)
        guard let m else { return .on }
        let c = circle(m)
        await services.store.ensureAuth(c)
        do { try await services.store.register(c, token: token) } catch { return .failed }
        refreshed.insert("\(c.circle):\(c.slot)")
        return .on
    }

    public func disable(_ m: HearthMembership?) async {
        services.toggle.set(false)
        if let m { await services.store.unregister(circle(m)) }
        refreshed.removeAll()
    }

    /// After an alert is published: wake the circle's other devices (never fails the alert).
    public func ping(_ m: HearthMembership) async {
        try? await services.store.ping(circle(m), id: crypto.randomId())
    }

    /// On leaving a circle: take this device's token out of it.
    public func forget(_ m: HearthMembership) async { await services.store.unregister(circle(m)) }
}
