// Composition root: wires domain, records, application and infra (the only place that knows every
// layer). Views get the AppModel and the PatientController, never an SDK.
import BackgroundTasks
import InclusionApplication
import InclusionDomain
import InclusionInfra
import InclusionRecords
import SwiftUI
import UserNotifications

/// Shared records data from the bundle (packages/conformance/records, copied as a folder).
struct BundleRecords: RecordsData {
    private static func text(_ name: String) -> String {
        guard let url = Bundle.main.url(forResource: "records", withExtension: nil)?.appendingPathComponent(name) else { return "" }
        return (try? String(contentsOf: url, encoding: .utf8)) ?? ""
    }
    let drugs = DrugTable.parse(text("drugs.json"))
    let zip = ZipIndex(text("zip-centroids.txt"))
    func sample(_ id: String) -> SamplePatient? { SamplePatient.parse(Self.text("patients/\(id).json")) }
}

@MainActor @Observable
final class AppModel {
    /// One per process: the app delegate's background work and the scene share it.
    static let shared = AppModel()

    let auth: AuthPort
    /// Google and Apple sign-in for the sign-in screen (busy state and the last message).
    let providerSignIn: ProviderSignIn
    let patient: PatientController
    /// Daily Pulse, on the same workspace as `patient`.
    let pulse: PulseController
    /// Hearth, the family circle of the open workspace (PRV-14).
    let hearth: HearthController
    /// Patient-portal connect (REC-03), on the same workspace as `patient`.
    let portal: PortalConnect
    /// HealthKit's observer queries (RBC on iOS): registered once per launch.
    private var healthWatch: (@Sendable () -> Void)?
    private let trials: TrialsPort
    let push: MessagingPush
    /// Hearth push (content-free): set it as HearthCircle.push and call sync(_:) when a circle opens.
    let hearthPush: HearthPush?
    private let lockPort: DeviceLockPort
    private let connectivity: ConnectivityPort
    private let preferences: PreferencesPort
    var user: SessionUser?
    /// PRV-09: covering the app until Face ID (or the passcode) unlocks it.
    var locked = false
    /// A tap on a circle alert's notice: the workspace opens its Circle tab, then clears this.
    var openCircle = false
    /// PRV-04: whether any network path is usable (airplane mode turns it off).
    var online = true
    private(set) var lockPolicy: LockPolicy
    /// When the app left the screen, on a monotonic clock (see LockPolicy), never the wall clock.
    private var backgroundedAt: UInt64?
    private var listener: AnyObject?

    private init() {
        let token = ProcessInfo.processInfo.environment["FIRAAppCheckDebugToken"] ?? Bundle.main.object(forInfoDictionaryKey: "APPCHECK_DEBUG_TOKEN") as? String
        let copy = NotificationCopy(quiet: t("ios_notify_quiet"), reminder: t("ios_notify_reminder"))
        let infra = createInfra(publicAppURL: URL(string: "https://inclusion-2fd28-app.web.app")!, appCheckDebugToken: token, copy: copy,
                                signingKeys: Bundle.main.url(forResource: "keys", withExtension: "json"))
        auth = infra.auth
        providerSignIn = ProviderSignIn(auth: infra.auth)
        push = infra.push
        if let messaging = infra.hearthPushMessaging, let store = infra.hearthPushStore {
            hearthPush = HearthPush(crypto: HearthCrypto(), services: HearthPushServices(messaging: messaging, store: store,
                                                                                        toggle: HearthPushSwitch(preferences: infra.preferences)))
        } else {
            hearthPush = nil
        }
        lockPort = infra.lock
        connectivity = infra.connectivity
        preferences = infra.preferences
        let policy = LockPolicy(enabled: infra.preferences.bool("pref.lock") ?? false, timeout: Int(infra.preferences.string("pref.lockTimeout") ?? "") ?? 60)
        lockPolicy = policy
        locked = policy.enabled
        let services = infra.services(BundleRecords())
        patient = PatientController(services: services)
        portal = PortalConnect(patient: patient)
        trials = services.trials
        pulse = PulseController(patient: patient, device: services.device, clock: services.clock, notifications: services.notifications,
                                shipped: Self.shippedTriageProgram(), reminderBody: t("pulse_notify_body"))
        hearth = HearthController(services: .init(crypto: infra.hearthCrypto, mailbox: infra.hearthMailbox ?? MemoryCircleMailbox(), device: services.device,
                                                  host: DeviceModelHearthHost(device: services.device, judgeText: relayJudgeText(services.device),
                                                                              auditText: relayAuditText(services.device)), notifications: services.notifications))
        hearth.notifyBody = { t("hearth_notifyBody", ["name": $0]) }
        // Content-free push for circle alerts (lane D): pings on alert, slots refreshed when a circle opens.
        hearth.push = hearthPush
        patient.judgeRouter = hearth
        user = auth.current()
        patient.start()
        patient.bindSession(user)
        listener = auth.observe { [weak self] u in
            Task { @MainActor in self?.user = u; self?.patient.bindSession(u) }
        }
        auth.setLanguage(Locale.current.language.languageCode?.identifier ?? "en")
        let updates = connectivity.updates()
        Task { [weak self] in for await up in updates { self?.online = up } }
    }

    /// Registers HealthKit's observer queries. Called from didFinishLaunching: HealthKit wakes a
    /// closed app for new clinical records only if they are registered there (background delivery).
    func watchHealth() {
        guard healthWatch == nil else { return }
        healthWatch = patient.watchHealthResults()
    }

    /// The triage program this build ships (packages/conformance/records/triage-program-1.json).
    private static func shippedTriageProgram() -> TriageProgram {
        let url = Bundle.main.url(forResource: "records", withExtension: nil)?.appendingPathComponent("triage-program-1.json")
        let raw = url.flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode(JSONValue.self, from: $0) }
        guard let p = TriageProgram.parse(raw) else { fatalError("The shipped triage program is missing or invalid.") }
        return p
    }

    /// Daily Pulse: a newer triage program from the loaded trial bundle, if one is published.
    func triageProgram() async -> JSONValue? { await trials.triageProgram() }

    // MARK: Minimum version (OPS-05)

    var appVersion: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0" }
    var updateRequired: Bool { isUpdateRequired(current: appVersion, minimum: patient.settings.minAppVersionIos) }

    // MARK: Lock (PRV-09)

    var lockKind: LockKind { lockPort.kind() }

    func setLock(_ on: Bool) async {
        // Turning the lock on proves the person can unlock first, so they can't lock themselves out.
        if on, await !lockPort.authenticate(t("ios_lock_reason")) { return }
        lockPolicy.enabled = on
        preferences.set("pref.lock", on)
    }

    func setLockTimeout(_ seconds: Int) {
        lockPolicy = LockPolicy(enabled: lockPolicy.enabled, timeout: seconds)
        preferences.set("pref.lockTimeout", String(seconds))
    }

    func unlock() async {
        if await lockPort.authenticate(t("ios_lock_reason")) { locked = false }
    }

    // MARK: Lifecycle

    func phase(_ p: ScenePhase) {
        switch p {
        case .background:
            backgroundedAt = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)
            patient.inForeground = false
            Background.schedule(resume: patient.state.screeningPending)
        case .active:
            patient.inForeground = true
            if backgroundedAt != nil, lockPolicy.shouldLock(backgroundedAt: backgroundedAt, now: clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) { locked = true }
            backgroundedAt = nil
            // MAT-13: a screening interrupted in the background picks up where it stopped.
            patient.resumeIfInterrupted()
            Task { await patient.refreshModel(); await patient.refreshSettings() }
        default: break
        }
    }
}

/// UIKit entry points: APNs for the trial-list topic, silent pushes and background tasks (TRI-06,
/// MAT-13), and how a notification shows while the app is open.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        Background.register()
        AppModel.shared.watchHealth()
        application.registerForRemoteNotifications()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in await AppModel.shared.push.didRegister(apnsToken: deviceToken) }
    }

    /// The topic ping carries no content: it only says a new trial list exists.
    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any]) async -> UIBackgroundFetchResult {
        let patient = await MainActor.run { AppModel.shared.patient }
        return await patient.backgroundRefresh() ? .newData : .noData
    }

    /// A tap on a circle alert's notice (or a Hearth push) opens the Family circle and its alerts.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        guard info["open"] as? String == circleAlertOpen || info["t"] as? String == "hearth" else { return }
        await MainActor.run { AppModel.shared.openCircle = true }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        // A Hearth push while the app is open: the Family circle screen shows the alert itself.
        if notification.request.content.userInfo["t"] as? String == "hearth" { return [] }
        return [.banner, .list]
    }
}

/// Background work: a periodic trial-list check and resuming an interrupted screening.
enum Background {
    static let refresh = "app.inclusion.refresh"
    static let resume = "app.inclusion.resume"

    /// BGTask is not Sendable; it is only touched again to say the work is done.
    private final class Handle: @unchecked Sendable { let task: BGTask; init(_ t: BGTask) { task = t } }

    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: refresh, using: nil) { task in
            let handle = Handle(task)
            let work = Task { @MainActor in
                _ = await AppModel.shared.patient.backgroundRefresh()
                schedule(resume: false)
                handle.task.setTaskCompleted(success: !Task.isCancelled)
            }
            task.expirationHandler = { work.cancel() }
        }
        BGTaskScheduler.shared.register(forTaskWithIdentifier: resume, using: nil) { task in
            let handle = Handle(task)
            let work = Task { @MainActor in
                let patient = AppModel.shared.patient
                patient.resumeIfInterrupted()
                while patient.running && !Task.isCancelled { try? await Task.sleep(nanoseconds: 500_000_000) }
                if Task.isCancelled { patient.pauseScreening() }
                handle.task.setTaskCompleted(success: !Task.isCancelled)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func schedule(resume pending: Bool) {
        let r = BGAppRefreshTaskRequest(identifier: refresh)
        r.earliestBeginDate = Date(timeIntervalSinceNow: 6 * 3600)
        try? BGTaskScheduler.shared.submit(r)
        if pending {
            let p = BGProcessingTaskRequest(identifier: resume)
            p.requiresNetworkConnectivity = false
            p.requiresExternalPower = false
            try? BGTaskScheduler.shared.submit(p)
        }
    }
}

@main
struct InclusionApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model = AppModel.shared
    @AppStorage("theme") private var theme = "system"
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            let night = theme == "night"
            Group {
                if model.updateRequired { UpdateRequiredView() } else { RootView() }
            }
            .environment(model)
            .modifier(HearthWiring(patient: model.patient, pulse: model.pulse, hearth: model.hearth))
            .environment(model.patient)
            .environment(model.hearth)
            .environment(model.portal)
            .environment(\.lowStimulation, night)
            .tint(night ? Brand.nightTint : Brand.primary)
            .preferredColorScheme(theme == "light" ? .light : theme == "dark" || night ? .dark : nil)
            .transaction { if night { $0.disablesAnimations = true } }
            .overlay { if night { NightFilter() } }
            .overlay { if model.locked { LockView().environment(model) } }
            // In the app switcher snapshot, an app with the lock on shows nothing of the person's data.
            .overlay { if (model.lockPolicy.enabled || model.locked) && scenePhase != .active { PrivacyCover() } }
            .onChange(of: scenePhase) { _, p in model.phase(p) }
            // Background delivery is on only while an account's workspace is open, never in a demo.
            .task(id: "\(model.user != nil)-\(model.patient.ready)-\(model.patient.isDemo)") {
                await model.patient.syncHealthBackground(signedIn: model.user != nil)
            }
            // Google sign-in returns to the app through its reversed-client-ID URL scheme.
            .onOpenURL { _ = handleSignInURL($0) }
        }
    }
}

/// Hearth push's device-wide switch: a preference on this device, never health data.
struct HearthPushSwitch: PushSwitchPort {
    let preferences: PreferencesPort
    func isOn() -> Bool { preferences.bool("pref.hearthPush") ?? false }
    func set(_ on: Bool) { preferences.set("pref.hearthPush", on) }
}
