// Services on this device only, with no network: quiet local notifications (PRV-11, MAT-07), the app
// lock (PRV-09), connectivity for the Airplane Challenge (PRV-04) and device preferences.
import Foundation
import InclusionApplication
import InclusionDomain
import LocalAuthentication
import Network
import UserNotifications

// MARK: - Notifications

/// Every notification is quiet: no trial, condition or group on the lock screen, and with previews
/// hidden the system shows the placeholder instead. Amendment notices are passive (no sound, no
/// lighting the screen).
public final class LocalNotifications: NotificationsPort, @unchecked Sendable {
    public static let category = "inclusion.quiet"
    private let placeholder: String

    public init(placeholder: String) {
        self.placeholder = placeholder
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: Self.category, actions: [], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: placeholder, options: []),
        ])
    }

    private var center: UNUserNotificationCenter { .current() }

    public func authorization() async -> NotificationAuth {
        switch await center.notificationSettings().authorizationStatus {
        case .authorized, .ephemeral: .allowed
        case .provisional: .provisional
        case .denied: .denied
        default: .notAsked
        }
    }

    public func requestAuthorization(provisional: Bool) async -> NotificationAuth {
        let current = await authorization()
        if current == .allowed || current == .denied || (provisional && current == .provisional) { return current }
        _ = try? await center.requestAuthorization(options: provisional ? [.alert, .provisional] : [.alert, .sound])
        return await authorization()
    }

    private func content(_ body: String, passive: Bool) -> UNMutableNotificationContent {
        let c = UNMutableNotificationContent()
        c.body = body
        c.categoryIdentifier = Self.category
        c.threadIdentifier = "inclusion"
        c.interruptionLevel = passive ? .passive : .active
        if !passive { c.sound = .default }
        return c
    }

    public func schedule(_ r: LocalReminder) async -> Bool {
        guard let d = parseIsoDate(r.date) else { return false }
        let when = DateComponents(year: d.y, month: d.m, day: d.d, hour: r.hour)
        let request = UNNotificationRequest(identifier: r.id, content: content(r.body, passive: false),
                                            trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false))
        return (try? await center.add(request)) != nil
    }

    public func cancel(_ ids: [String]) async {
        center.removePendingNotificationRequests(withIdentifiers: ids)
        center.removeDeliveredNotifications(withIdentifiers: ids)
    }

    public func removeAll() async {
        center.removeAllPendingNotificationRequests()
        center.removeAllDeliveredNotifications()
    }

    /// Daily Pulse: one repeating reminder at the chosen local time, quiet text only.
    public func scheduleDaily(id: String, hour: Int, minute: Int, body: String) async -> Bool {
        let when = DateComponents(hour: hour, minute: minute)
        let request = UNNotificationRequest(identifier: id, content: content(body, passive: false),
                                            trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: true))
        return (try? await center.add(request)) != nil
    }

    /// Calm mode's reminder: one quiet notification at an exact moment, nothing about results.
    public func scheduleAt(id: String, at: Date, body: String) async -> Bool {
        let when = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: at)
        let request = UNNotificationRequest(identifier: id, content: content(body, passive: false),
                                            trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false))
        return (try? await center.add(request)) != nil
    }

    public func postQuietUpdate(_ body: String) async {
        let request = UNNotificationRequest(identifier: "amendment-watch", content: content(body, passive: true), trigger: nil)
        try? await center.add(request)
    }

    /// Hearth: its own notice (it never replaces another feature's), quiet like the others; a tap
    /// opens the Family circle. The app name heads it, so the lock screen reads "Inclusion: Rosa may
    /// need a call."
    public func postCircleAlert(_ body: String) async {
        let c = content(body, passive: true)
        c.userInfo = ["open": circleAlertOpen]
        try? await center.add(UNNotificationRequest(identifier: "hearth-alert", content: c, trigger: nil))
    }
}

// MARK: - App lock

public struct BiometricLock: DeviceLockPort {
    public init() {}

    public func kind() -> LockKind {
        let ctx = LAContext()
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { return .none }
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        switch ctx.biometryType {
        case .faceID: return .faceID
        case .touchID: return .touchID
        case .opticID: return .opticID
        default: return .passcode
        }
    }

    /// Face ID, Touch ID or Optic ID, falling back to the device passcode.
    public func authenticate(_ reason: String) async -> Bool {
        (try? await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) ?? false
    }
}

// MARK: - Connectivity

/// Watches whether any network path is usable (NWPathMonitor only observes; it sends nothing).
public struct PathConnectivity: ConnectivityPort {
    public init() {}
    public func updates() -> AsyncStream<Bool> {
        AsyncStream { continuation in
            let monitor = NWPathMonitor()
            monitor.pathUpdateHandler = { continuation.yield($0.status == .satisfied) }
            continuation.onTermination = { _ in monitor.cancel() }
            monitor.start(queue: DispatchQueue(label: "app.inclusion.connectivity"))
        }
    }
}

// MARK: - Preferences

public struct DevicePreferences: PreferencesPort, @unchecked Sendable {
    private let defaults: UserDefaults
    public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }
    public func bool(_ key: String) -> Bool? { defaults.object(forKey: key) as? Bool }
    public func set(_ key: String, _ value: Bool?) { if let value { defaults.set(value, forKey: key) } else { defaults.removeObject(forKey: key) } }
    public func string(_ key: String) -> String? { defaults.string(forKey: key) }
    public func set(_ key: String, _ value: String?) { if let value { defaults.set(value, forKey: key) } else { defaults.removeObject(forKey: key) } }
}
