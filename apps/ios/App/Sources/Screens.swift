// Root (guests see welcome and sign-in; a session sees the workspace), welcome, sign-in, home,
// records and facts. Mirrors the web and Android screens.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import AuthenticationServices
import SwiftUI
import UniformTypeIdentifiers

/// The localized message for an auth failure; never reveals whether an email has an account.
func authMessage(_ e: any Error) -> String { key("errors_" + ((e as? AuthError)?.rawValue ?? "unknown")) }

func importMessage(_ e: ImportError) -> String { key("records_errors_\(e.rawValue)", key("ios_export_\(e.rawValue)")) }

struct RootView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        if app.user == nil { NavigationStack { WelcomeView() } } else { Workspace() }
    }
}

struct Workspace: View {
    @Environment(PatientController.self) private var patient
    var body: some View {
        if !patient.ready { ProgressView(t("app_loading")) } else {
            TabView {
                Tab(t("appNav_home"), systemImage: "house") { NavigationStack { HomeView() } }
                Tab(t("appNav_facts"), systemImage: "checklist") { NavigationStack { FactsView() } }
                Tab(t("appNav_results"), systemImage: "magnifyingglass") { NavigationStack { ResultsView() } }
                Tab(t("appNav_doorCheck"), systemImage: "door.left.hand.open") { NavigationStack { DoorCheckView() } }
                Tab(t("appNav_privacy"), systemImage: "lock") { NavigationStack { PrivacyView() } }
            }
            // PRV-08: where the AI runs, on every screen.
            .tabViewBottomAccessory { CapabilityBadge() }
        }
    }
}

// MARK: - Welcome and sign-in

struct WelcomeView: View {
    @Environment(AppModel.self) private var app
    @State private var busy = false
    @State private var error: String?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(t("landing_eyebrow").uppercased()).font(.caption.weight(.semibold)).foregroundStyle(Brand.primary)
                Text(t("landing_titleCloud")).font(.largeTitle.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Text(t("landing_titleDevice")).font(.largeTitle.weight(.semibold)).foregroundStyle(Brand.primary)
                Text(t("landing_lede"))
                Muted(t("landing_heroNote"))
                Button {
                    busy = true; error = nil
                    Task { do { _ = try await app.auth.startDemo() } catch { self.error = authMessage(error) }; busy = false }
                } label: { Text(busy ? t("demo_starting") : t("demo_start")).frame(maxWidth: .infinity, minHeight: 44) }
                .buttonStyle(.borderedProminent).disabled(busy)
                NavigationLink { EmailAuthView(create: false) } label: { Text(t("auth_signInTitle")).frame(maxWidth: .infinity, minHeight: 44) }.buttonStyle(.bordered)
                if let error { Banner(text: error, tone: .error) }
                Card(title: t("landing_deviceTitle")) { Muted(t("landing_deviceBody")) }
                Card(title: t("landing_noAccountTitle")) { Muted(t("landing_noAccountBody")) }
                Card(title: t("landing_demoTitle")) { Muted(t("landing_demoBody")) }
                Muted(t("footer_disclaimer"))
            }.padding()
        }
    }
}

struct EmailAuthView: View {
    @Environment(AppModel.self) private var app
    let create: Bool
    @State private var email = ""
    @State private var password = ""
    @State private var message: (String, Tone)?
    @State private var busy = false
    private func run(_ f: @escaping () async throws -> Void) {
        busy = true; message = nil
        Task { do { try await f() } catch { message = (authMessage(error), .error) }; busy = false }
    }
    var body: some View {
        Form {
            Section { Header(eyebrow: t("app_name"), title: t(create ? "auth_createTitle" : "auth_signInTitle")) }
            Section {
                ProviderButtons()
                NavigationLink(t("auth_phone")) { PhoneView() }
            }
            Section(t("auth_orEmail")) {
                TextField(t("auth_email"), text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                SecureField(t("auth_password"), text: $password).textContentType(create ? .newPassword : .password)
                Button(t(create ? "auth_createSubmit" : "auth_signInSubmit")) {
                    if (try? #/^[^@\s]+@[^@\s]+\.[^@\s]+$/#.wholeMatch(in: email.trimmingCharacters(in: .whitespaces))) == nil { message = (t("validation_email"), .error); return }
                    if password.isEmpty { message = (t("validation_passwordRequired"), .error); return }
                    if create && password.count < 8 { message = (t("validation_passwordLength", ["min": 8]), .error); return }
                    run { if create { _ = try await app.auth.createAccount(email, password) } else { _ = try await app.auth.signInEmail(email, password) } }
                }.disabled(busy)
                if !create {
                    Button(t("auth_forgotPassword")) { Task { await app.auth.sendPasswordReset(email); message = (t("auth_resetSent"), .success) } }
                }
                if let (m, tone) = message { Banner(text: m, tone: tone) }
            }
            Section {
                NavigationLink(t(create ? "auth_signInLink" : "auth_createLink")) { EmailAuthView(create: !create) }
            }
        }
    }
}

/// Google, then Apple next to it (App Store guideline 4.8), as on the web and Android. Apple's
/// button is the system one (HIG); a closed sheet shows nothing, a failure the plain auth message.
struct ProviderButtons: View {
    @Environment(AppModel.self) private var app
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        let flow = app.providerSignIn
        VStack(spacing: 10) {
            ForEach(SignInProvider.allCases, id: \.self) { provider in
                switch provider {
                case .google:
                    Button { Task { await flow.start(.google) } } label: {
                        HStack(spacing: 8) {
                            if flow.busy == .google { ProgressView() }
                            Text(t("auth_google"))
                        }.frame(maxWidth: .infinity, minHeight: 44)
                    }.buttonStyle(.bordered)
                case .apple:
                    AppleIDButton(dark: scheme == .dark) { Task { await flow.start(.apple) } }
                        .id(scheme)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .overlay { if flow.busy == .apple { ProgressView().tint(scheme == .dark ? .black : .white) } }
                        .opacity(flow.busy == nil ? 1 : 0.6)
                }
            }
            if let k = flow.errorKey { Banner(text: key(k, key("errors_unknown")), tone: .error) }
        }
        .disabled(flow.busy != nil)
        .listRowSeparator(.hidden)
    }
}

/// Apple's own "Continue with Apple" button: black in light mode, white in dark mode, localized by
/// the system. The style is fixed at creation, so the view is rebuilt when the scheme changes.
struct AppleIDButton: UIViewRepresentable {
    let dark: Bool
    let action: () -> Void
    func makeCoordinator() -> Coordinator { Coordinator(action) }
    func makeUIView(context: Context) -> ASAuthorizationAppleIDButton {
        let b = ASAuthorizationAppleIDButton(authorizationButtonType: .continue, authorizationButtonStyle: dark ? .white : .black)
        b.cornerRadius = 22  // a capsule at 44 pt, like the bordered buttons around it
        b.addTarget(context.coordinator, action: #selector(Coordinator.tap), for: .touchUpInside)
        return b
    }
    func updateUIView(_ b: ASAuthorizationAppleIDButton, context: Context) {
        context.coordinator.action = action
        b.isEnabled = context.environment.isEnabled
    }
    final class Coordinator: NSObject {
        var action: () -> Void
        init(_ action: @escaping () -> Void) { self.action = action }
        @objc func tap() { action() }
    }
}

struct PhoneView: View {
    @Environment(AppModel.self) private var app
    @State private var number = ""
    @State private var code = ""
    @State private var verification: (id: String, e164: String)?
    @State private var error: String?
    var body: some View {
        Form {
            Section { Header(eyebrow: t("app_name"), title: t("phone_title"), lede: t("phone_hint")) }
            Section {
                if let v = verification {
                    Muted(t("phone_codeSent", ["phone": v.e164]))
                    TextField(t("phone_code"), text: $code).keyboardType(.numberPad).textContentType(.oneTimeCode)
                    Button(t("phone_confirm")) {
                        guard code.count == 6 else { error = t("validation_code"); return }
                        Task { do { _ = try await app.auth.confirmPhoneCode(v.id, code) } catch { self.error = authMessage(error) } }
                    }
                    Button(t("phone_changeNumber")) { verification = nil; code = "" }
                } else {
                    TextField(t("phone_placeholder"), text: $number).keyboardType(.phonePad).textContentType(.telephoneNumber)
                    Button(t("phone_send")) {
                        let e164 = number.filter { !" ().-".contains($0) }
                        guard (try? #/^\+[1-9]\d{6,14}$/#.wholeMatch(in: e164)) != nil else { error = t("validation_phone"); return }
                        Task { do { verification = (try await app.auth.sendPhoneCode(e164), e164) } catch { self.error = authMessage(error) } }
                    }
                }
                if let error { Banner(text: error, tone: .error) }
            }
        }
    }
}

// MARK: - Home and records

struct SamplePicker: View {
    @Environment(PatientController.self) private var patient
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach([("rosa", "home_sampleRosa", "home_sampleRosaBody"), ("daniel", "home_sampleDaniel", "home_sampleDanielBody"), ("mei", "home_sampleMei", "home_sampleMeiBody")], id: \.0) { s in
                Card(title: t(s.1)) {
                    Muted(t(s.2))
                    Button(t("home_loadSample", ["name": t(s.1).components(separatedBy: ",")[0]])) { patient.loadSample(s.0) }
                        .buttonStyle(.borderedProminent).tapTarget()
                }
            }
            Muted(t("home_replaceWarning"))
        }
    }
}

/// REC-14: whose workspace is open; switching opens that person's own encrypted vault.
struct ProfileSwitcher: View {
    @Environment(PatientController.self) private var patient
    @Binding var manage: Bool
    var body: some View {
        Menu {
            Button { Task { await patient.switchProfile(nil) } } label: {
                if patient.profiles.active == nil { Label(t("profiles_self"), systemImage: "checkmark") } else { Text(t("profiles_self")) }
            }
            ForEach(patient.profiles.list) { p in
                Button { Task { await patient.switchProfile(p.id) } } label: {
                    if patient.profiles.active == p.id { Label(p.label, systemImage: "checkmark") } else { Text(p.label) }
                }
            }
            Divider()
            Button(t("profiles_manage")) { manage = true }
        } label: {
            Label(patient.activeProfile?.label ?? t("profiles_self"), systemImage: "person.2").tapTarget()
        }
        .accessibilityLabel(t("profiles_label"))
        .accessibilityValue(patient.activeProfile?.label ?? t("profiles_self"))
    }
}

struct HomeView: View {
    @Environment(PatientController.self) private var patient
    @State private var manageProfiles = false
    var body: some View {
        let s = patient.state
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("home_eyebrow"), title: s.sources.first { $0.kind == .SAMPLE }.map { t("home_titleSample", ["name": $0.label]) } ?? t("home_title"), lede: t("home_lede"))
                if let p = patient.activeProfile { Banner(text: t("profiles_active", ["name": p.label])) }
                // Results Before the Call: new lab values and reports.
                NavigationLink { NewResultsView() } label: {
                    Label(t("inbox_nav") + (patient.resultsUnread > 0 ? " (\(patient.resultsUnread))" : ""), systemImage: "chart.line.uptrend.xyaxis")
                }.buttonStyle(.bordered).tapTarget()
                if !patient.alerts.isEmpty {
                    Card(title: t("ios_amend_homeTitle")) {
                        Muted(t("ios_amend_homeBody"))
                        ForEach(patient.alerts, id: \.nctId) { a in
                            NavigationLink { TrialView(id: a.nctId) } label: {
                                VStack(alignment: .leading) {
                                    Text(patient.programsById[a.nctId]?.title ?? a.nctId).multilineTextAlignment(.leading)
                                    Muted(t("ios_amend_shift", ["from": groupName(a.from), "to": groupName(a.to)]))
                                }
                            }
                        }
                        Button(t("home_dismiss")) { patient.dismissChanges() }.tapTarget()
                    }
                } else if !s.changes.isEmpty {
                    Card(title: t("home_changesTitle")) {
                        Muted(t("home_changesBody"))
                        ForEach(s.changes.prefix(5), id: \.nctId) { c in NavigationLink("\(c.nctId): \(key("groups_\(c.to.rawValue)"))") { TrialView(id: c.nctId) } }
                        Button(t("home_dismiss")) { patient.dismissChanges() }.tapTarget()
                    }
                }
                if !patient.answers.isEmpty { Card(title: t("home_answersTitle")) { Muted(t("home_answersBody")); NavigationLink(t("home_reviewAnswers")) { BriefView() } } }
                if s.facts.isEmpty {
                    if patient.isDemo { Card(title: t("home_pickSample")) { Muted(t("home_pickSampleBody")); SamplePicker() } }
                    else {
                        Card(title: t("home_startTitle")) {
                            Muted(t("home_startBody"))
                            ButtonRow {
                                NavigationLink(t("home_startButton")) { RecordsView() }.buttonStyle(.borderedProminent).tapTarget()
                                NavigationLink(t("interview_start")) { InterviewView() }.buttonStyle(.bordered).tapTarget()
                            }
                        }
                    }
                } else {
                    let c = patient.counts
                    Card(title: t("home_factsCard")) {
                        Text(t(c.confirmed == 1 ? "home_factsConfirmedOne" : "home_factsConfirmedOther", ["count": c.confirmed]) + " · " + t("home_factsToReview", ["count": c.toReview]))
                        if c.conflicts > 0 { Text(t("home_factsConflicts", ["count": c.conflicts])) }
                    }
                    Card(title: t("home_travelCard")) { Muted(s.travel.map { t("home_travelSet", ["km": $0.radiusKm, "zip": $0.zip]) } ?? t("home_travelUnset")) }
                    let trials = patient.insights?.results.trials ?? []
                    Card(title: t("home_resultsCard")) {
                        let possible = trials.filter { $0.group == .possibleMatch }.count
                        let needs = trials.filter { $0.group == .needsConversation }.count
                        Muted(t("home_resultsBody", ["possible": t(possible == 1 ? "home_resultsPossibleOne" : "home_resultsPossibleOther", ["count": possible]), "needs": t(needs == 1 ? "home_resultsNeedsOne" : "home_resultsNeedsOther", ["count": needs])]))
                        Button(t("home_checkTrials")) { patient.runScreening() }.buttonStyle(.borderedProminent).tapTarget()
                    }
                    if let impacts = patient.insights?.impacts, !impacts.isEmpty {
                        Card(title: t("home_nextSteps")) {
                            ForEach(impacts.prefix(3), id: \.fact) { i in Text("• \(factLabel(i.fact)): \(t(i.settles == 1 ? "impact_settlesOne" : "impact_settlesOther", ["count": i.settles]))") }
                        }
                    }
                }
                if !patient.programs.isEmpty {
                    ButtonRow {
                        NavigationLink(t("browse_fromHome")) { BrowseView() }.buttonStyle(.bordered).tapTarget()
                        NavigationLink(t("compare_nav")) { SavedCompareView() }.buttonStyle(.bordered).tapTarget()
                        NavigationLink(t("glossary_nav")) { GlossaryView() }.buttonStyle(.bordered).tapTarget()
                    }
                }
                NextVisitCard()
                HearthAlertsCard()
                ButtonRow {
                    NavigationLink(t("pulse_nav")) { PulseView() }.buttonStyle(.borderedProminent).tapTarget()
                    NavigationLink(t("hearth_nav")) { HearthView() }.buttonStyle(.bordered).tapTarget()
                    NavigationLink(t("appNav_records")) { RecordsView() }.buttonStyle(.bordered).tapTarget()
                    NavigationLink(t("appNav_brief")) { BriefView() }.buttonStyle(.bordered).tapTarget()
                    NavigationLink(t("crossroads_nav")) { CrossroadsView() }.buttonStyle(.bordered).tapTarget()
                    NavigationLink(t("visitLoop_nav")) { VisitsView() }.buttonStyle(.bordered).tapTarget()
                    NavigationLink(t("preferences_label")) { SettingsView() }.buttonStyle(.bordered).tapTarget()
                }
                if !s.airplaneOffered && !s.facts.isEmpty {
                    Card(title: t("home_airplaneTitle")) {
                        Muted(t("home_airplaneBody"))
                        ButtonRow {
                            NavigationLink(t("ios_airplane_start")) { AirplaneChallengeView() }.buttonStyle(.borderedProminent).tapTarget()
                            Button(t("home_airplaneDone")) { patient.markAirplaneOffered() }.tapTarget()
                        }
                    }
                }
            }.padding()
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { ProfileSwitcher(manage: $manageProfiles) } }
        .navigationDestination(isPresented: $manageProfiles) { ProfilesView() }
    }
}

struct RecordsView: View {
    @Environment(PatientController.self) private var patient
    @State private var result: Result<ImportSummary, ImportError>?
    @State private var report = ""
    @State private var reportTitle = ""
    /// Which file the picker is for: a FHIR file, or an Apple Health export (zip or folder).
    @State private var picking: UTType = .json
    @State private var pickerOpen = false
    @State private var healthEmpty = false
    @State private var snap = SnapState()
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("records_eyebrow"), title: t("records_title"), lede: t("records_lede"))
                switch result {
                case .success(let s)?: Banner(text: t(s.facts == 1 ? "records_importedOne" : "records_importedOther", ["facts": s.facts]) + (s.fromModel > 0 ? " " + t(s.fromModel == 1 ? "records_importedModelOne" : "records_importedModelOther", ["count": s.fromModel]) : ""), tone: .success)
                case .failure(let e)?: Banner(text: importMessage(e), tone: .error)
                case nil: EmptyView()
                }
                Card(title: t("records_samplesTitle")) { SamplePicker() }
                PortalCard()
                Card(title: t("interview_cardTitle")) {
                    Muted(t("interview_cardBody"))
                    NavigationLink(t("interview_start")) { InterviewView() }.buttonStyle(.borderedProminent).tapTarget()
                }
                if patient.medicalRecordsAvailable {
                    Card(title: t("appleHealth_title")) {
                        Muted(t("appleHealth_body"))
                        if patient.isDemo { Muted(t("appleHealth_demo")) } else {
                            Button(t("appleHealth_connect")) {
                                Task {
                                    let r = await patient.importMedicalRecords(label: t("appleHealth_title"))
                                    if case .failure(.NOTHING_FOUND) = r { healthEmpty = true; result = nil } else { healthEmpty = false; result = r }
                                }
                            }.buttonStyle(.borderedProminent).tapTarget()
                            if healthEmpty { Banner(text: t("appleHealth_empty")) }
                        }
                    }
                }
                ReportSnapCard(state: $snap) { result = .success($0) }
                if patient.isDemo { Banner(text: t("records_demoOnly")) } else {
                    Card(title: t("ios_export_title")) {
                        Muted(t("ios_export_body"))
                        ButtonRow {
                            Button(t("ios_export_zip")) { picking = .zip; pickerOpen = true }.buttonStyle(.borderedProminent).tapTarget()
                            Button(t("ios_export_folder")) { picking = .folder; pickerOpen = true }.buttonStyle(.bordered).tapTarget()
                        }
                    }
                    Card(title: t("records_fileTitle")) {
                        Muted(t("records_fileBody"))
                        Button(t("records_fileButton")) { picking = .json; pickerOpen = true }.buttonStyle(.borderedProminent).tapTarget()
                    }
                    Card(title: t("records_reportTitle")) {
                        Muted(t("records_reportBody"))
                        TextField(t("records_reportTitleLabel"), text: $reportTitle).textFieldStyle(.roundedBorder)
                        TextEditor(text: $report).frame(minHeight: 120).overlay(RoundedRectangle(cornerRadius: 8).stroke(.quaternary))
                            .accessibilityLabel(t("records_reportLabel"))
                        Button(t("records_reportButton")) {
                            Task { result = await patient.readReport(report, title: reportTitle.isEmpty ? t("records_reportTitleDefault") : reportTitle) }
                        }.disabled(report.trimmingCharacters(in: .whitespaces).isEmpty).tapTarget()
                    }
                }
                Card(title: t("records_timelineTitle")) { Muted(t("records_timelineBody")); NavigationLink(t("records_timelineButton")) { TimelineView() } }
                if !patient.state.sources.isEmpty {
                    Card(title: t("records_sourcesTitle")) {
                        ForEach(Array(patient.state.sources.enumerated()), id: \.offset) { _, s in
                            Text(t(s.facts == 1 ? "records_sourceLineOne" : "records_sourceLineOther", ["kind": key("records_source_\(s.kind.rawValue)"), "label": s.label, "count": s.facts]))
                        }
                    }
                }
            }.padding()
        }
        .fileImporter(isPresented: $pickerOpen, allowedContentTypes: picking == .json ? [.json, .plainText, .data] : [picking]) { r in
            let kind = picking
            guard case .success(let url) = r else { return }
            Task {
                let ok = url.startAccessingSecurityScopedResource()
                defer { if ok { url.stopAccessingSecurityScopedResource() } }
                if kind == .json {
                    result = await patient.importFhir((try? String(contentsOf: url, encoding: .utf8)) ?? "", label: url.lastPathComponent)
                    return
                }
                // REC-04: read on the device; export.xml is never opened.
                result = await patient.importHealthExport({ () throws(HealthExportError) -> [JSONValue] in
                    kind == .folder ? try HealthExport.readFolder(url) : try HealthExport.readZip(url)
                }, label: url.lastPathComponent)
            }
        }
    }
}

// MARK: - Facts

struct FactsView: View {
    @Environment(PatientController.self) private var patient
    @State private var editing: String?
    @State private var showMissing = false
    @State private var zip = ""
    @State private var radius = 200
    @State private var travelMessage: (String, Tone)?
    var body: some View {
        let facts = patient.state.facts
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section { Header(eyebrow: t("facts_eyebrow"), title: t("facts_title"), lede: t("facts_lede")) }
            if facts.isEmpty {
                Section {
                    Text(t("empty_factsTitle")).font(.headline)
                    Muted(t("empty_factsBody"))
                    NavigationLink(t("facts_addRecords")) { RecordsView() }
                    NavigationLink(t("interview_start")) { InterviewView() }
                }
            } else {
                Section {
                    Button(t("facts_confirmAll")) { patient.confirmAllFacts() }.buttonStyle(.borderedProminent).disabled(patient.counts.toReview == 0).tapTarget()
                    Muted(t("facts_confirmAllHint"))
                }
                ForEach(factAreas(), id: \.area) { area in
                    let present = area.ids.compactMap { facts[$0] }
                    if !present.isEmpty {
                        Section(key("areas_\(area.area)")) { ForEach(present, id: \.id) { f in FactRow(fact: f) { editing = f.id } } }
                    }
                }
                Section { NavigationLink(t("facts_timelineLink")) { TimelineView() } }
            }
            Section(t("travel_title")) {
                Muted(t("travel_body"))
                TextField(t("travel_zip"), text: $zip).keyboardType(.numberPad)
                Picker(t("travel_radius"), selection: $radius) {
                    ForEach([50, 100, 200, 400, 800], id: \.self) { Text(t("travel_radiusOption", ["km": $0])).tag($0) }
                    Text(t("travel_anywhere")).tag(5000)
                }
                Button(t("travel_save")) { travelMessage = patient.setTravel(zip, radiusKm: radius).map { (key("travel_errors_\($0.rawValue)"), .error) } ?? (t("travel_saved"), .success) }
                Button(t("travel_clear")) { patient.clearTravel(); zip = "" }
                if let (m, tone) = travelMessage { Banner(text: m, tone: tone) }
            }
            Section(t("facts_missingTitle")) {
                Muted(t("facts_missingBody"))
                let missing = FactCatalog.ordered.map(\.id).filter { facts[$0] == nil }
                Button(showMissing ? t("facts_hideMissing") : t("facts_showMissing", ["count": missing.count])) { showMissing.toggle() }
                if showMissing {
                    ForEach(missing, id: \.self) { id in
                        HStack { Text(factLabel(id)); Spacer(); Button(t("facts_add")) { editing = id }.tapTarget().accessibilityLabel("\(t("facts_add")): \(factLabel(id))") }
                    }
                }
            }
        }
        .onAppear { zip = patient.state.travel?.zip ?? ""; radius = patient.state.travel?.radiusKm ?? 200 }
        .sheet(item: Binding(get: { editing.map(IdBox.init) }, set: { editing = $0?.id })) { box in FactEditor(id: box.id) }
    }
}

struct IdBox: Identifiable { let id: String }

func sourceLine(_ s: FactSource) -> String {
    let doc = key("documents_\(s.document.rawValue)")
    return s.date.map { t("facts_sourceDated", ["source": doc, "date": formatDate($0)]) } ?? doc
}

struct FactRow: View {
    @Environment(PatientController.self) private var patient
    let fact: ForgedFact
    let onEdit: () -> Void
    var body: some View {
        let def = FactCatalog.def(fact.id)
        VStack(alignment: .leading, spacing: 6) {
            Text(factLabel(fact.id)).font(.headline)
            Text(valueLabel(fact.id, fact.value) + (fact.candidate.qualifier.map { " (\($0))" } ?? "")).font(.title3)
            Group {
                if !fact.conflicts.isEmpty { Label(t("facts_statusConflict"), systemImage: "exclamationmark.triangle.fill") }
                else if fact.status == .CONFIRMED { Label(t("facts_statusConfirmed"), systemImage: "checkmark.circle.fill") }
                else { Label(t("facts_statusToReview"), systemImage: "questionmark.circle") }
            }.font(.caption)
            Muted("\(t("facts_source")): \(sourceLine(fact.source)) · \(key("methods_\(fact.method.rawValue)"))")
            // REC-11: how old a lab or scan is, and what that means.
            if let observed = fact.candidate.observedAt {
                Muted(t("facts_observed", ["date": formatDate(observed)]))
                if let maxAge = def?.maxAgeMonths, let age = monthsSince(observed), age > maxAge {
                    Label(t("facts_stale", ["months": age]), systemImage: "clock").font(.footnote)
                }
            }
            if let q = fact.source.quote, !q.isEmpty { Text("\(t("facts_quote")): “\(q)”").italic().font(.callout) }
            if !fact.conflicts.isEmpty { Disagreement(fact: fact) }
            ButtonRow {
                if fact.status != .CONFIRMED && fact.conflicts.isEmpty { Button(t("common_confirm")) { patient.confirm(fact.id) }.buttonStyle(.borderedProminent).tapTarget() }
                Button(t("common_edit"), action: onEdit).buttonStyle(.bordered).tapTarget()
                Button(t("common_remove"), role: .destructive) { patient.remove(fact.id) }.buttonStyle(.borderless).tapTarget()
            }
        }
        .padding(.vertical, 4)
    }

    private func monthsSince(_ iso: String) -> Int? {
        guard let from = parseIsoDate(String(iso.prefix(10))), let now = parseIsoDate(patient.today) else { return nil }
        return wholeMonthsBetween(from, now)
    }
}

/// REC-10: the values the records hold, side by side with their source and date; the most recent
/// biopsy is suggested, and the person chooses.
struct Disagreement: View {
    @Environment(PatientController.self) private var patient
    let fact: ForgedFact
    var body: some View {
        let suggested = suggestedValue(fact)
        VStack(alignment: .leading, spacing: 8) {
            Text(t("facts_conflictTitle")).font(.subheadline.weight(.semibold))
            Muted(t("facts_conflictBody"))
            ForEach(Array(([fact.candidate] + fact.conflicts).enumerated()), id: \.offset) { i, c in
                VStack(alignment: .leading, spacing: 4) {
                    Text(valueLabel(fact.id, c.value) + (c.qualifier.map { " (\($0))" } ?? "")).font(.headline)
                    Muted(sourceLine(c.source))
                    if c == suggested { Label(c.source.document == .PATHOLOGY_REPORT ? t("ios_contradiction_suggested") : t("ios_contradiction_newest"), systemImage: "star.fill").font(.caption) }
                    if let q = c.source.quote, !q.isEmpty { Text("“\(q)”").italic().font(.footnote) }
                    if c == suggested { Button(t("facts_useThis")) { patient.resolve(fact.id, c) }.buttonStyle(.borderedProminent).tapTarget() }
                    else { Button(t("facts_useThis")) { patient.resolve(fact.id, c) }.buttonStyle(.bordered).tapTarget() }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(.quaternary.opacity(i == 0 ? 0.6 : 0.3), in: RoundedRectangle(cornerRadius: 10))
                .accessibilityElement(children: .contain)
            }
        }
    }
}

struct FactEditor: View {
    @Environment(PatientController.self) private var patient
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var text = ""
    @State private var choice: String?
    @State private var picked = Set<String>()
    @State private var complete = false
    @State private var date = Date()
    @State private var measured = Date()
    @State private var error: String?
    var body: some View {
        let def = FactCatalog.def(id)
        NavigationStack {
            Form {
                if let help = Optional(key("factHelp_\(id)", "")), !help.isEmpty { Muted(help) }
                switch def?.kind {
                case .enum?: Picker(t("facts_value"), selection: $choice) { ForEach(def!.domain, id: \.self) { Text(key("values_\($0)", $0)).tag(Optional($0)) } }.pickerStyle(.inline)
                case .boolean?: Picker(t("facts_value"), selection: $choice) { Text(t("facts_yes")).tag(Optional("true")); Text(t("facts_no")).tag(Optional("false")) }.pickerStyle(.inline)
                case .set?:
                    ForEach(def!.domain, id: \.self) { v in Toggle(key("values_\(v)", v), isOn: Binding(get: { picked.contains(v) }, set: { if $0 { picked.insert(v) } else { picked.remove(v) } })) }
                    Toggle(t("facts_listComplete"), isOn: $complete)
                    Muted(t("facts_listCompleteHint"))
                case .date?: DatePicker(t("facts_date"), selection: $date, in: ...Date(), displayedComponents: .date)
                default: TextField(t("facts_value") + (def?.unit.map { " (\($0))" } ?? ""), text: $text).keyboardType(.decimalPad)
                }
                // Labs and scans count only with the date they were measured (REC-11).
                if def?.maxAgeMonths != nil { DatePicker(t("facts_measuredOn"), selection: $measured, in: ...Date(), displayedComponents: .date) }
                if let error { Banner(text: error, tone: .error) }
            }
            .navigationTitle(t("facts_editTitle", ["fact": factLabel(id)]))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(t("common_cancel")) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button(t("common_save")) { save(def) } }
            }
            .onAppear {
                let f = patient.state.facts[id]
                let v = f?.value
                choice = v?.stringValue ?? (v.flatMap { if case .bool(let b) = $0 { return b ? "true" : "false" }; return nil })
                text = v?.finiteNumber.map(formatNumber) ?? v?.stringValue ?? ""
                picked = Set(v?.members ?? [])
                complete = f?.candidate.complete == true
                if def?.kind == .date, let d = dayDate(v?.stringValue) { date = d }
                if let d = dayDate(f?.candidate.observedAt) { measured = d }
            }
        }
    }

    private func save(_ def: FactDef?) {
        guard let def else { return }
        var value: JSONValue?
        switch def.kind {
        case .enum: value = choice.map { .string($0) }
        case .boolean: value = choice.map { .bool($0 == "true") }
        case .set: value = .set(def.domain.filter { picked.contains($0) })
        case .date: value = .string(isoDay(date))
        case .integer, .number:
            if let n = Double(text.replacingOccurrences(of: ",", with: ".")), (def.minimum.map { n >= $0 } ?? true), (def.maximum.map { n <= $0 } ?? true), def.kind == .number || n.rounded() == n { value = .number(n) }
        }
        guard let value else {
            error = def.kind == .enum || def.kind == .boolean ? t("facts_choose") : t("facts_invalidNumber", ["min": formatNumber(def.minimum ?? 0), "max": formatNumber(def.maximum ?? 0)])
            return
        }
        patient.setValue(id, FactInput(value: value, observedAt: def.maxAgeMonths != nil ? isoDay(measured) : nil, complete: complete && def.kind == .set))
        dismiss()
    }
}

struct TimelineView: View {
    @Environment(PatientController.self) private var patient
    @State private var timeline: Timeline?
    @State private var saved = false
    var body: some View {
        List {
            Section { Header(eyebrow: t("timeline_eyebrow"), title: t("timeline_title"), lede: t("timeline_lede")) }
            if let tl = timeline, !tl.regimens.isEmpty {
                ForEach(Array(tl.regimens.enumerated()), id: \.offset) { i, r in
                    Section(r.setting == .METASTATIC ? t("timeline_line", ["n": tl.regimens[...i].filter { $0.setting == .METASTATIC }.count]) : r.setting == .EARLY ? t("timeline_early") : t("timeline_uncertain")) {
                        Muted(t("timeline_range", ["start": formatDate(r.start), "end": r.end.map(formatDate) ?? t("timeline_ongoing")]))
                        ForEach(Array(r.courses.enumerated()), id: \.offset) { ci, c in
                            HStack { Text("• \(c.label)"); Spacer(); if r.courses.count > 1 { Button(t("timeline_split")) { timeline = splitCourse(tl, i, ci) }.tapTarget() } }
                        }
                        if r.uncertain { Banner(text: t("timeline_overlap"), tone: .warning) }
                        Picker(t("timeline_setting"), selection: Binding(get: { r.setting }, set: { timeline = setSetting(tl, i, $0) })) {
                            Text(t("timeline_settingMetastatic")).tag(Setting.METASTATIC); Text(t("timeline_settingEarly")).tag(Setting.EARLY); Text(t("timeline_settingUncertain")).tag(Setting.UNCERTAIN)
                        }
                        if i < tl.regimens.count - 1 { Button(t("timeline_merge")) { timeline = mergeWithNext(tl, i) } }
                    }
                }
                Section {
                    Text(tl.metastaticLines.map { t("timeline_count", ["count": $0]) } ?? t("timeline_countUnknown")).font(.headline)
                    Button(t("timeline_confirm")) { patient.applyTimeline(tl); saved = true }.buttonStyle(.borderedProminent).tapTarget()
                    if saved { Banner(text: t("timeline_confirmed"), tone: .success) }
                }
            } else {
                Section {
                    Text(t("empty_timelineTitle")).font(.headline)
                    Muted(t("empty_timelineBody"))
                }
            }
        }
        .onAppear { timeline = patient.timeline }
    }
}
