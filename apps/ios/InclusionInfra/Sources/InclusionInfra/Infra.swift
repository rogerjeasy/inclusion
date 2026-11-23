// InclusionInfra: the only package that imports Firebase, network or crypto APIs. Egress.swift is
// the one module that opens network connections (PRV-05); Auth.swift owns sign-in; Sealing.swift
// holds AES-GCM, the vault and the ledger; AILogic.swift and Models.swift the
// models (Firebase AI Logic) and their tools; PageReader.swift on-device text recognition.
import FirebaseAppCheck
import FirebaseCore
import FirebaseFirestore
import Foundation
import InclusionApplication
import InclusionDomain
import InclusionRecords

/// The engine's JSON everywhere in this module (FirebaseAILogic has a type of the same name).
typealias JSONValue = InclusionDomain.JSONValue

public struct Infra: Sendable {
    public let auth: AuthPort
    public let lock: DeviceLockPort
    public let connectivity: ConnectivityPort
    public let preferences: PreferencesPort
    /// For the app delegate: the APNs token unlocks the trial-list topic (TRI-06).
    public let push: MessagingPush
    public let services: @Sendable (RecordsData) -> PatientServices
    /// Hearth (PRV-14): CryptoKit for the circle and its Firestore capability mailboxes.
    public var hearthCrypto: any HearthCryptoPort = HearthCrypto()
    public var hearthMailbox: (any CircleMailboxPort)?
}

/// Configures Firebase (App Check before anything else) and builds every adapter.
@MainActor
public func createInfra(publicAppURL: URL, appCheckDebugToken: String?, copy: NotificationCopy, signingKeys: URL?) -> Infra {
    #if DEBUG
    if let t = appCheckDebugToken, !t.isEmpty { UserDefaults.standard.set(t, forKey: "FIRAAppCheckDebugToken") }
    AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
    #else
    AppCheck.setAppCheckProviderFactory(AppAttestProviderFactoryWrapper())
    #endif
    FirebaseApp.configure()
    let db = Firestore.firestore()
    let settings = db.settings
    settings.cacheSettings = PersistentCacheSettings()
    db.settings = settings
    let ledger = VaultLedger()
    let egress = Egress(ledger: ledger, baseURL: publicAppURL, db: db)
    let config = RemoteConfigAdapter(egress: egress)
    let judge = JudgeRouter(backend: AILogicJudgeBackend(egress: egress), config: config, clock: SystemClock())
    let device = AILogicDeviceModel(generator: FoundationModelsGenerator(), ledger: ledger)
    // Results Before the Call: the public test explainer (cloud first, then the device, then the glossary).
    let explainer = ExplainerRouter(backend: AILogicExplainerBackend(egress: egress), ledger: ledger, config: config, cloudAllowed: { cloudModelAllowed() })
    let healthResults = makeHealthResults()
    let glossary = bundledGlossary()
    let trials = BundleTrials(egress: egress, keys: loadSigningKeys(signingKeys))
    let relay = FirestoreRelay(egress: egress)
    let reports = FirestoreReports(egress: egress)
    let telemetry = FunctionsTelemetry(egress: egress)
    let pressure = FunctionsPressure(egress: egress)
    let push = MessagingPush(egress: egress)
    let notifications = LocalNotifications(placeholder: copy.quiet)
    let preferences = DevicePreferences()
    let hearthMailbox = FirestoreMailbox(db: db, ledger: ledger)
    var infra = Infra(auth: FirebaseAuthAdapter(), lock: BiometricLock(), connectivity: PathConnectivity(), preferences: preferences, push: push) { data in
        PatientServices(openVault: { KeychainVault(owner: $0) }, ledger: ledger, trials: trials, judge: judge, device: device,
                        relay: relay, reports: reports, config: config, data: data, clock: SystemClock(),
                        medical: makeMedicalRecords(), telemetry: telemetry, pressure: pressure, notifications: notifications,
                        push: push, preferences: preferences, copy: copy, random: secureRandom,
                        explainer: explainer, healthResults: healthResults, glossary: glossary,
                        pageReader: VisionPageReader())
    let portalHTTP = PortalHTTP()
    return Infra(auth: FirebaseAuthAdapter(), lock: BiometricLock(), connectivity: PathConnectivity(), preferences: preferences, push: push) { data in
        var services = PatientServices(openVault: { KeychainVault(owner: $0) }, ledger: ledger, trials: trials, judge: judge, device: device,
                        relay: relay, reports: reports, config: config, data: data, clock: SystemClock(),
                        medical: makeMedicalRecords(), telemetry: telemetry, pressure: pressure, notifications: notifications,
                        push: push, preferences: preferences, copy: copy, random: secureRandom,
                        explainer: explainer, healthResults: healthResults, glossary: glossary)
        // REC-03 / RBC-02: the public SMART Health IT sandbox (synthetic patients), via the egress module.
        services.portal = SmartPortal(ledger: ledger, transport: portalHTTP)
        services.resultsPortal = ResultsPortal(ledger: ledger, transport: portalHTTP)
        return services
    }
    infra.hearthMailbox = hearthMailbox
    return infra
}

/// Cost control, as on the web: debug builds never reach the paid cloud model unless AI_LIVE=true.
func cloudModelAllowed() -> Bool {
    #if DEBUG
    return ProcessInfo.processInfo.environment["AI_LIVE"] == "true"
    #else
    return true
    #endif
}

/// The trial glossary's shared patterns, bundled with the app (packages/conformance/records).
func bundledGlossary() -> Glossary? {
    guard let url = Bundle.main.url(forResource: "records", withExtension: nil)?.appendingPathComponent("glossary.json"),
          let text = try? String(contentsOf: url, encoding: .utf8) else { return nil }
    return Glossary(json: text)
}

/// Uniform [0, 1) from the system CSPRNG (randomized response, profile ids).
@Sendable func secureRandom() -> Double {
    var g = SystemRandomNumberGenerator()
    return Double(g.next() >> 11) / Double(1 << 53)
}

/// Release builds attest with App Attest (AGENTS.md §1.7: App Check stays on); the entitlement
/// com.apple.developer.devicecheck.appattest-environment is in App/Inclusion.entitlements.
final class AppAttestProviderFactoryWrapper: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? { AppAttestProvider(app: app) }
}
