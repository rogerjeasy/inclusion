// Privacy and settings: the Privacy Dial, Model Readiness (PRV-07), the Airplane Challenge
// (PRV-04), Amendment Watch (TRI-06), the app lock (PRV-09), anonymous counts (PRV-13, ECO-04),
// the Criteria Pressure Map (ECO-02), the Model Report Card (OPS-03), the ledger and Panic Wipe.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI
import UserNotifications

struct PrivacyView: View {
    @Environment(PatientController.self) private var patient
    @Environment(AppModel.self) private var app
    @State private var confirmCloud = false
    @State private var showLeaves = false
    @State private var confirmWipe = false
    @State private var wiped = false
    @State private var notifications: NotificationAuth?
    var body: some View {
        List {
            Section { Header(eyebrow: t("privacy_eyebrow"), title: t("privacy_title"), lede: t("privacy_lede")) }
            Section(t("privacy_dialTitle")) {
                if patient.isDemo { Muted(t("privacy_demoNote")) }
                Picker(t("privacy_dialTitle"), selection: Binding(get: { patient.state.privacy }, set: { m in
                    if m == .CLOUD_BACKUP { if patient.state.privacy != m { confirmCloud = true } } else { patient.setPrivacy(m) }
                })) {
                    Text(t("privacy_dialDevice")).tag(PrivacyMode.DEVICE_ONLY)
                    Text(t("privacy_dialCloud")).tag(PrivacyMode.CLOUD_BACKUP)
                }.pickerStyle(.inline).disabled(patient.isDemo)
                Muted(t(patient.state.privacy == .DEVICE_ONLY ? "privacy_dialDeviceBody" : "privacy_dialCloudBody"))
                if patient.state.privacy == .CLOUD_BACKUP && !patient.settings.cloudBackupEnabled { TurnedOff() }
                Button(t("privacy_whatLeaves")) { showLeaves.toggle() }.tapTarget()
                if showLeaves { Muted(t("privacy_whatLeavesLede")); Text(patient.summary?.text ?? "").font(.caption.monospaced()).textSelection(.enabled) }
            }
            PrivacyLadderSection()
            Section(t("ios_model_title")) {
                ReadinessStatus()
                NavigationLink(t("ios_capability_open")) { ModelReadinessView() }
            }
            Section(t("ios_airplane_title")) {
                Muted(t("privacy_airplaneBody"))
                NavigationLink(t("ios_airplane_start")) { AirplaneChallengeView() }
            }
            Section(t("ios_notify_watchTitle")) {
                Muted(t("ios_notify_watchBody"))
                Toggle(t("ios_notify_watchToggle"), isOn: Binding(get: { patient.amendmentWatch }, set: { on in Task { await patient.setAmendmentWatch(on); await loadAuth() } }))
                Muted(t("ios_notify_lockScreen"))
                if patient.amendmentWatch, notifications == .denied { Banner(text: t("ios_notify_denied"), tone: .warning); SettingsLink() }
            }
            Section(t("ios_lock_title")) {
                Muted(t("ios_lock_body"))
                if app.lockKind == .none { Banner(text: t("ios_lock_unavailable"), tone: .warning) } else {
                    Toggle(t("ios_lock_toggle", ["method": t("ios_lock_\(app.lockKind.rawValue)")]), isOn: Binding(get: { app.lockPolicy.enabled }, set: { on in Task { await app.setLock(on) } }))
                    if app.lockPolicy.enabled {
                        Picker(t("ios_lock_after"), selection: Binding(get: { app.lockPolicy.timeout }, set: { app.setLockTimeout($0) })) {
                            ForEach(LockPolicy.timeouts, id: \.self) { s in
                                Text(s == 0 ? t("ios_lock_immediately") : s == 60 ? t("ios_lock_minute") : t("ios_lock_minutes", ["minutes": s / 60])).tag(s)
                            }
                        }
                    }
                }
            }
            Section(t("ios_telemetry_title")) {
                Toggle(t("ios_telemetry_usage"), isOn: Binding(get: { patient.telemetryOn }, set: { patient.setTelemetry($0) }))
                Muted(t("ios_telemetry_usageBody"))
                if !patient.settings.featureImpactCounters { TurnedOff() }
                else if patient.isDemo { Muted(t("ios_telemetry_demo")) }
                else {
                    Toggle(t("ios_telemetry_impact"), isOn: Binding(get: { patient.impactOn }, set: { patient.setImpact($0) }))
                    Muted(t("ios_telemetry_impactBody"))
                }
            }
            Section(t("pressure_optTitle")) {
                if !patient.settings.featurePressureMap { TurnedOff() } else {
                    Muted(t("pressure_optBody"))
                    if patient.isDemo { Muted(t("pressure_optDemo")) } else {
                        Toggle(t("pressure_optLabel"), isOn: Binding(get: { patient.state.pressureOptIn }, set: { patient.setPressureOptIn($0) }))
                        if let at = patient.state.pressureSentAt { Muted(t("pressure_lastSent", ["date": formatDate(at)])) }
                    }
                    NavigationLink(t("pressure_seeMap")) { PressureMapView() }
                }
            }
            Section(t("ios_reportCard_nav")) { NavigationLink(t("ios_reportCard_title")) { ReportCardView() } }
            Section(t("privacy_ledgerTitle")) {
                Muted(t("privacy_ledgerLede"))
                let l = patient.ledger
                let onDevice = l.filter { $0.purpose == .MODEL_ON_DEVICE }.count
                let encrypted = l.filter { $0.dataClass == .ENCRYPTED }.count
                let toCloud = l.filter { $0.dataClass == .DEIDENTIFIED }.count
                let downloads = l.filter { $0.dataClass == .PUBLIC }.count
                Text(t("privacy_ledgerSummary", ["onDevice": t(onDevice == 1 ? "privacy_ledgerOnDeviceOne" : "privacy_ledgerOnDeviceOther", ["count": onDevice]), "encrypted": t(encrypted == 1 ? "privacy_ledgerEncryptedOne" : "privacy_ledgerEncryptedOther", ["count": encrypted]), "cloud": t(toCloud == 1 ? "privacy_ledgerCloudOne" : "privacy_ledgerCloudOther", ["count": toCloud]), "public": t(downloads == 1 ? "privacy_ledgerPublicOne" : "privacy_ledgerPublicOther", ["count": downloads])])).font(.headline)
                if l.isEmpty { Muted(t("privacy_ledgerEmpty")) } else {
                    ShareLink(item: ledgerText(l), preview: SharePreview(t("privacy_ledgerExport"))) { Label(t("privacy_ledgerExport"), systemImage: "square.and.arrow.up") }.tapTarget()
                }
                ForEach(l.prefix(40), id: \.id) { e in
                    VStack(alignment: .leading) {
                        Text(key("privacy_purposes_\(e.purpose.rawValue)", key("ios_purposes_\(e.purpose.rawValue)")))
                        Muted("\(formatDate(e.at)) · \(e.host) · \(key("privacy_classes_\(e.dataClass.rawValue)")) · \(e.bytesOut) / \(e.bytesIn) B")
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Section(t("privacy_wipeTitle")) {
                Muted(t("privacy_wipeBody"))
                if !patient.profiles.list.isEmpty { Muted(t("profiles_wipeNote")) }
                Button(t("privacy_wipeButton"), role: .destructive) { confirmWipe = true }.tapTarget()
                if wiped { Banner(text: t("privacy_wiped"), tone: .success) }
                Picker(t("privacy_autoWipe"), selection: Binding(get: { patient.state.autoWipeDays ?? 0 }, set: { patient.setAutoWipe($0 == 0 ? nil : $0) })) {
                    Text(t("privacy_autoWipeNever")).tag(0)
                    ForEach([7, 30, 90], id: \.self) { Text(t("privacy_autoWipeDays", ["days": $0])).tag($0) }
                }
            }
        }
        .task { await patient.refreshModel(); await loadAuth() }
        .alert(t("privacy_dialConfirmTitle"), isPresented: $confirmCloud) {
            Button(t("privacy_dialConfirm")) { patient.setPrivacy(.CLOUD_BACKUP) }
            Button(t("common_cancel"), role: .cancel) {}
        } message: { Text(t("privacy_dialConfirmBody")) }
        .alert(t("privacy_wipeTitle"), isPresented: $confirmWipe) {
            Button(t("privacy_wipeButton"), role: .destructive) { Task { await patient.wipe(); BriefPDF.discard(); SymptomStoryPDF.discard(); wiped = true } }
            Button(t("common_cancel"), role: .cancel) {}
        } message: { Text(t("privacy_wipeConfirm")) }
    }

    private func loadAuth() async { notifications = await AppModel.notificationAuth() }

    /// The ledger as a file a privacy reviewer can read: where, why, how much, what kind of data.
    private func ledgerText(_ l: [LedgerEntry]) -> String {
        ([["time", "host", "purpose", "bytesOut", "bytesIn", "dataClass", "carriesPatientData"].joined(separator: "\t")]
         + l.map { [$0.at, $0.host, $0.purpose.rawValue, String($0.bytesOut), String($0.bytesIn), $0.dataClass.rawValue, String($0.carriesPatientData)].joined(separator: "\t") })
            .joined(separator: "\n")
    }
}

struct SettingsLink: View {
    @Environment(\.openURL) private var openURL
    var body: some View {
        Button(t("ios_model_openSettings")) { if let u = URL(string: UIApplication.openSettingsURLString) { openURL(u) } }.tapTarget()
    }
}

extension AppModel {
    static func notificationAuth() async -> NotificationAuth {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .authorized, .ephemeral: .allowed
        case .provisional: .provisional
        case .denied: .denied
        default: .notAsked
        }
    }
}

// MARK: - Model Readiness (PRV-07)

struct ReadinessStatus: View {
    @Environment(PatientController.self) private var patient
    var body: some View {
        let a = patient.modelAvailability ?? .unavailable
        let text = switch a {
        case .available: t("ios_model_available")
        case .downloading: t("ios_model_downloading")
        case .notEnabled: t("ios_model_notEnabled")
        case .notEligible: t("ios_model_notEligible")
        case .unavailable: t("ios_model_unavailable")
        }
        Label(text, systemImage: a == .available ? "checkmark.circle.fill" : a == .downloading ? "arrow.down.circle" : "exclamationmark.circle")
            .accessibilityElement(children: .combine)
    }
}

struct ModelReadinessView: View {
    @Environment(PatientController.self) private var patient
    @State private var warming = false
    var body: some View {
        let a = patient.modelAvailability ?? .unavailable
        // What each state says about the three requirements; nil when it can't be known yet.
        let device: Bool? = a == .notEligible ? false : a == .unavailable ? nil : true
        let enabled: Bool? = a == .notEnabled ? false : a == .notEligible || a == .unavailable ? nil : true
        let model: Bool? = a == .available ? true : a == .downloading ? false : nil
        List {
            Section { Header(eyebrow: t("privacy_eyebrow"), title: t("ios_model_title"), lede: t("ios_model_lede")) }
            Section {
                ReadinessStatus()
                if a == .downloading { ProgressView().accessibilityLabel(t("ios_model_downloading")); Muted(t("ios_model_checking")) }
                if a == .notEnabled { SettingsLink() }
                if a == .available {
                    if patient.modelWarm { Label(t("ios_model_warm"), systemImage: "bolt.fill") }
                    else {
                        Button { Task { warming = true; await patient.prewarmModel(); warming = false } } label: {
                            Text(warming ? t("ios_model_warming") : t("ios_model_warmUp"))
                        }.buttonStyle(.borderedProminent).disabled(warming).tapTarget()
                    }
                }
            }
            Section(t("ios_model_requirements")) {
                Requirement(text: t("ios_model_reqDevice"), met: device)
                Requirement(text: t("ios_model_reqEnabled"), met: enabled)
                Requirement(text: t("ios_model_reqModel"), met: model)
            }
            if a != .available { Section { Muted(t("ios_model_cloudNote")) } }
        }
        .navigationTitle(t("ios_model_title"))
        .task {
            // The model downloads by itself; look again every few seconds while this is open.
            while !Task.isCancelled {
                await patient.refreshModel()
                if patient.modelAvailability == .available { break }
                try? await Task.sleep(nanoseconds: 5_000_000_000)
            }
        }
    }
}

struct Requirement: View {
    let text: String
    let met: Bool?
    var body: some View {
        let state = met == true ? t("ios_model_met") : met == false ? t("ios_model_notMet") : t("ios_model_unknown")
        Label { VStack(alignment: .leading) { Text(text); Muted(state) } } icon: {
            Image(systemName: met == true ? "checkmark.circle.fill" : met == false ? "circle" : "questionmark.circle")
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Airplane Challenge (PRV-04)

struct AirplaneChallengeView: View {
    @Environment(PatientController.self) private var patient
    @Environment(AppModel.self) private var app
    @State private var since: String?
    @State private var ran = false
    var body: some View {
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section { Header(eyebrow: t("privacy_eyebrow"), title: t("ios_airplane_title"), lede: t("ios_airplane_lede")) }
            Section {
                Label(t("ios_airplane_step1"), systemImage: "1.circle")
                Label(app.online ? t("ios_airplane_online") : t("ios_airplane_offline"), systemImage: app.online ? "wifi" : "airplane")
                    .font(.headline).accessibilityAddTraits(.updatesFrequently)
            }
            Section {
                Label(t("ios_airplane_step2"), systemImage: "2.circle")
                if patient.counts.confirmed == 0 || patient.programs.isEmpty { Banner(text: t("ios_airplane_needFacts"), tone: .warning) }
                else if patient.running {
                    ProgressView()
                    Muted(t("ios_airplane_running"))
                } else {
                    Button(t("ios_airplane_run")) {
                        since = ISO8601DateFormatter().string(from: Date())
                        ran = true
                        patient.markAirplaneOffered()
                        patient.runScreening()
                    }
                    .buttonStyle(.borderedProminent).disabled(app.online).tapTarget()
                    if app.online { Muted(t("ios_airplane_needOffline")) }
                }
            }
            if ran, let since, !patient.running {
                let proof = airplaneProof(patient.ledger, since: since)
                Section(t("ios_airplane_proofTitle")) {
                    Text(t("ios_airplane_proof", ["onDevice": proof.onDevice, "requests": proof.requests, "patient": proof.carryingData])).font(.headline)
                    if let s = patient.stats {
                        Banner(text: t("ios_airplane_done", ["trials": s.trials]), tone: .success)
                        Muted(t("ios_airplane_doneBody"))
                    }
                }
            }
        }
        .navigationTitle(t("ios_airplane_title"))
    }
}

// MARK: - Lock (PRV-09) and minimum version (OPS-05)

struct LockView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        ZStack {
            Rectangle().fill(.background).ignoresSafeArea()
            VStack(spacing: 16) {
                Image(systemName: "lock.fill").font(.system(size: 48)).foregroundStyle(Brand.primary).accessibilityHidden(true)
                Text(t("ios_lock_locked")).font(.title.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Text(t("ios_lock_lockedBody")).multilineTextAlignment(.center).foregroundStyle(.secondary)
                Button(t("ios_lock_unlock")) { Task { await app.unlock() } }.buttonStyle(.borderedProminent).tapTarget()
            }
            .padding()
        }
        .task { await app.unlock() }
    }
}

struct UpdateRequiredView: View {
    @Environment(\.openURL) private var openURL
    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "arrow.down.app").font(.system(size: 48)).foregroundStyle(Brand.primary).accessibilityHidden(true)
            Text(t("ios_config_updateTitle")).font(.title.weight(.semibold)).multilineTextAlignment(.center).accessibilityAddTraits(.isHeader)
            Text(t("ios_config_updateBody")).multilineTextAlignment(.center)
            Button(t("ios_config_updateButton")) { if let u = URL(string: "itms-apps://apps.apple.com/") { openURL(u) } }.buttonStyle(.borderedProminent).tapTarget()
        }
        .padding()
    }
}

// MARK: - Model Report Card (OPS-03)

struct ReportCardView: View {
    private let card: ReportCard? = {
        guard let url = Bundle.main.url(forResource: "report-card", withExtension: "json"), let text = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        return parseReportCard(RecordsJSON.parse(text))
    }()
    var body: some View {
        List {
            Section { Header(eyebrow: t("ios_reportCard_nav"), title: t("ios_reportCard_title"), lede: card.map { t("ios_reportCard_lede", ["size": $0.benchmarkSize, "benchmark": $0.benchmark]) }) }
            if let card {
                ForEach(card.rows) { row in
                    Section {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(key("ios_reportCard_backends_\(row.backend.replacingOccurrences(of: "-", with: "_"))", row.backend)).font(.headline)
                            if row.backend == "apple-foundation-models" { Label(t("ios_reportCard_thisDevice"), systemImage: "iphone").font(.caption) }
                            if let a = row.agreement {
                                Text(t("ios_reportCard_agreement", ["value": formatPercent(a)]))
                                if let u = row.unsafeErrorRate { Text(t("ios_reportCard_unsafe", ["value": formatPercent(u)])) }
                                if let u = row.unknownRate { Text(t("ios_reportCard_unknownRate", ["value": formatPercent(u)])) }
                                if let n = row.n, let at = row.measuredAt { Muted(t("ios_reportCard_measured", ["n": n, "date": formatDate(at)])) }
                            } else {
                                Muted(t("ios_reportCard_notMeasured"))
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            } else { Section { Muted(t("ios_reportCard_missing")) } }
        }
        .navigationTitle(t("ios_reportCard_nav"))
    }
}

// MARK: - Criteria Pressure Map (ECO-02)

struct PressureMapView: View {
    @Environment(PatientController.self) private var patient
    @State private var map: PressureMap?
    @State private var loaded = false
    var body: some View {
        List {
            Section { Header(eyebrow: t("pressure_eyebrow"), title: t("pressure_title"), lede: t("pressure_lede")) }
            Section(t("pressure_howTitle")) {
                Text("1. " + t("pressure_how1"))
                Text("2. " + t("pressure_how2"))
                Text("3. " + t("pressure_how3", ["p": Int((truthProbability() * 100).rounded())]))
                Text("4. " + t("pressure_how4"))
                Text("5. " + t("pressure_how5"))
            }
            Section(t("pressure_chartTitle")) {
                if !patient.settings.featurePressureMap { TurnedOff() }
                else if !loaded { ProgressView() }
                else if let map {
                    Muted(t("pressure_reports", ["count": map.reports]))
                    if !map.enough { Muted(t("pressure_notEnough", ["min": PRESSURE_MIN_REPORTS])) }
                    ForEach(map.categories, id: \.category) { c in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(key("pressure_categories_\(c.category.rawValue)"))
                            GeometryReader { g in
                                Capsule().fill(Brand.primary).frame(width: max(4, g.size.width * c.share))
                            }.frame(height: 8).accessibilityHidden(true)
                            Muted(t("pressure_share", ["share": Int((c.share * 100).rounded())]))
                        }
                        .accessibilityElement(children: .combine)
                    }
                    if map.suppressed > 0 { Muted(t(map.suppressed == 1 ? "pressure_suppressedOne" : "pressure_suppressedOther", ["count": map.suppressed])) }
                } else { Banner(text: t("pressure_unavailable"), tone: .warning) }
            }
            Section { Muted(t("pressure_method", ["k": PressureCategory.allCases.count])) }
        }
        .navigationTitle(t("pressure_nav"))
        .task { map = await patient.pressureMap(); loaded = true }
    }
}

// MARK: - Settings and caregiver profiles

struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @AppStorage("theme") private var theme = "system"
    var body: some View {
        List {
            Section(t("preferences_language")) {
                Muted(t("preferences_deviceLanguage", ["language": Locale.current.localizedString(forLanguageCode: Locale.current.language.languageCode?.identifier ?? "en") ?? ""]))
                Button(t("preferences_language")) { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }.tapTarget()
            }
            Section(t("preferences_appearance")) {
                Picker(t("preferences_appearance"), selection: $theme) {
                    Text(t("preferences_themeSystem")).tag("system"); Text(t("preferences_themeLight")).tag("light"); Text(t("preferences_themeDark")).tag("dark")
                    Text(t("ios_night_theme")).tag("night")
                }.pickerStyle(.inline)
                if theme == "night" { Muted(t("ios_night_body")) }
            }
            Section(t("profiles_eyebrow")) { NavigationLink(t("profiles_manage")) { ProfilesView() } }
            Section {
                if app.user?.anonymous == true {
                    Button(t("demo_restart")) { Task { _ = try? await app.auth.startDemo() } }.tapTarget()
                    Button(t("demo_end")) { Task { await app.auth.endDemo() } }.tapTarget()
                } else {
                    if let e = app.user?.email { Muted(e) }
                    Button(t("auth_signOut")) { Task { await app.auth.signOut() } }.tapTarget()
                }
            }
            Section { Muted(t("footer_license")); Muted(t("footer_disclaimer")) }
        }
    }
}

/// REC-14: several people on one device, each in a vault of their own.
struct ProfilesView: View {
    @Environment(PatientController.self) private var patient
    @State private var name = ""
    @State private var renaming: Profile?
    @State private var newName = ""
    @State private var removing: Profile?
    var body: some View {
        List {
            Section { Header(eyebrow: t("profiles_eyebrow"), title: t("profiles_title"), lede: t("profiles_lede")) }
            Section {
                row(label: t("profiles_selfName"), active: patient.profiles.active == nil) { Task { await patient.switchProfile(nil) } }
                ForEach(patient.profiles.list) { p in
                    VStack(alignment: .leading, spacing: 6) {
                        row(label: p.label, active: patient.profiles.active == p.id) { Task { await patient.switchProfile(p.id) } }
                        ButtonRow {
                            Button(t("profiles_rename")) { renaming = p; newName = p.label }.buttonStyle(.bordered).tapTarget()
                            Button(t("profiles_remove"), role: .destructive) { removing = p }.buttonStyle(.bordered).tapTarget()
                        }
                    }
                }
            }
            Section(t("profiles_addTitle")) {
                if patient.profiles.list.count >= MAX_PROFILES { Muted(t("profiles_full", ["max": MAX_PROFILES])) } else {
                    TextField(t("profiles_addLabel"), text: $name)
                    Muted(t("profiles_addHint"))
                    Button(t("profiles_add")) { Task { if await patient.addProfile(name) { name = "" } } }
                        .buttonStyle(.borderedProminent).disabled(cleanLabel(name) == nil).tapTarget()
                }
            }
            Section { Muted(t("profiles_wipeNote")) }
        }
        .navigationTitle(t("profiles_title"))
        .alert(t("profiles_renameLabel", ["name": renaming?.label ?? ""]), isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField(t("profiles_renameLabel", ["name": renaming?.label ?? ""]), text: $newName)
            Button(t("profiles_save")) { if let p = renaming { Task { await patient.renameProfile(p.id, newName) } } }
            Button(t("profiles_cancel"), role: .cancel) {}
        }
        .alert(t("profiles_removeConfirm", ["name": removing?.label ?? ""]), isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } })) {
            Button(t("profiles_removeYes"), role: .destructive) { if let p = removing { Task { await patient.removeProfile(p.id) } } }
            Button(t("profiles_cancel"), role: .cancel) {}
        }
    }

    private func row(label: String, active: Bool, open: @escaping () -> Void) -> some View {
        HStack {
            Text(label).font(.headline)
            Spacer()
            if active { Label(t("profiles_current"), systemImage: "checkmark.circle.fill").font(.caption) }
            else { Button(t("profiles_open"), action: open).buttonStyle(.bordered).tapTarget() }
        }
        .accessibilityElement(children: .combine)
    }
}
