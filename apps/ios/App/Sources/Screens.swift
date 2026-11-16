// Root (guests see welcome and sign-in; a session sees the workspace), welcome, sign-in, home,
// records and facts. Mirrors the web and Android screens.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI
import UniformTypeIdentifiers

/// The localized message for an auth failure; never reveals whether an email has an account.
func authMessage(_ e: any Error) -> String { key("errors_" + ((e as? AuthError)?.rawValue ?? "unknown")) }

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
                Text(t("landing_titleCloud")).font(.largeTitle.weight(.semibold))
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
                NavigationLink(t("auth_phone")) { PhoneView() }
                if let (m, tone) = message { Banner(text: m, tone: tone) }
            }
            Section {
                NavigationLink(t(create ? "auth_signInLink" : "auth_createLink")) { EmailAuthView(create: !create) }
            }
        }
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
                    Button(t("home_loadSample", ["name": t(s.1).components(separatedBy: ",")[0]])) { patient.loadSample(s.0) }.buttonStyle(.borderedProminent)
                }
            }
            Muted(t("home_replaceWarning"))
        }
    }
}

struct HomeView: View {
    @Environment(PatientController.self) private var patient
    var body: some View {
        let s = patient.state
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("home_eyebrow"), title: s.sources.first { $0.kind == .SAMPLE }.map { t("home_titleSample", ["name": $0.label]) } ?? t("home_title"), lede: t("home_lede"))
                if !s.changes.isEmpty {
                    Card(title: t("home_changesTitle")) {
                        Muted(t("home_changesBody"))
                        ForEach(s.changes.prefix(5), id: \.nctId) { c in NavigationLink("\(c.nctId): \(key("groups_\(c.to.rawValue)"))") { TrialView(id: c.nctId) } }
                        Button(t("home_dismiss")) { patient.dismissChanges() }
                    }
                }
                if !patient.answers.isEmpty { Card(title: t("home_answersTitle")) { Muted(t("home_answersBody")); NavigationLink(t("home_reviewAnswers")) { BriefView() } } }
                if s.facts.isEmpty {
                    if patient.isDemo { Card(title: t("home_pickSample")) { Muted(t("home_pickSampleBody")); SamplePicker() } }
                    else { Card(title: t("home_startTitle")) { Muted(t("home_startBody")); NavigationLink(t("home_startButton")) { RecordsView() } } }
                } else {
                    let c = patient.counts
                    Card(title: t("home_factsCard")) {
                        Text(t("home_factsConfirmed", ["count": c.confirmed]) + " · " + t("home_factsToReview", ["count": c.toReview]))
                        if c.conflicts > 0 { Text(t("home_factsConflicts", ["count": c.conflicts])) }
                    }
                    Card(title: t("home_travelCard")) { Muted(s.travel.map { t("home_travelSet", ["km": $0.radiusKm, "zip": $0.zip]) } ?? t("home_travelUnset")) }
                    let trials = patient.insights?.results.trials ?? []
                    Card(title: t("home_resultsCard")) {
                        Muted(t("home_resultsBody", ["possible": trials.filter { $0.group == .possibleMatch }.count, "needs": trials.filter { $0.group == .needsConversation }.count]))
                        Button(t("home_checkTrials")) { patient.runScreening() }.buttonStyle(.borderedProminent)
                    }
                    if let impacts = patient.insights?.impacts, !impacts.isEmpty {
                        Card(title: t("home_nextSteps")) {
                            ForEach(impacts.prefix(3), id: \.fact) { i in Text("• \(factLabel(i.fact)): \(t(i.settles == 1 ? "impact_settlesOne" : "impact_settlesOther", ["count": i.settles]))") }
                        }
                    }
                }
                if !patient.programs.isEmpty {
                    HStack {
                        NavigationLink(t("browse_fromHome")) { BrowseView() }.buttonStyle(.bordered)
                        NavigationLink(t("compare_nav")) { SavedCompareView() }.buttonStyle(.bordered)
                        NavigationLink(t("glossary_nav")) { GlossaryView() }.buttonStyle(.bordered)
                    }
                }
                HStack {
                    NavigationLink(t("appNav_records")) { RecordsView() }.buttonStyle(.bordered)
                    NavigationLink(t("appNav_brief")) { BriefView() }.buttonStyle(.bordered)
                    NavigationLink(t("preferences_label")) { SettingsView() }.buttonStyle(.bordered)
                }
                if !s.airplaneOffered && !s.facts.isEmpty {
                    Card(title: t("home_airplaneTitle")) { Muted(t("home_airplaneBody")); Button(t("home_airplaneDone")) { patient.markAirplaneOffered() } }
                }
            }.padding()
        }
    }
}

struct RecordsView: View {
    @Environment(PatientController.self) private var patient
    @State private var result: Result<ImportSummary, ImportError>?
    @State private var report = ""
    @State private var reportTitle = ""
    @State private var importing = false
    @State private var healthEmpty = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("records_eyebrow"), title: t("records_title"), lede: t("records_lede"))
                switch result {
                case .success(let s)?: Banner(text: t("records_imported", ["facts": s.facts]) + (s.fromModel > 0 ? " " + t("records_importedModel", ["count": s.fromModel]) : ""), tone: .success)
                case .failure(let e)?: Banner(text: key("records_errors_\(e.rawValue)"), tone: .error)
                case nil: EmptyView()
                }
                Card(title: t("records_samplesTitle")) { SamplePicker() }
                if patient.medicalRecordsAvailable {
                    Card(title: t("appleHealth_title")) {
                        Muted(t("appleHealth_body"))
                        if patient.isDemo { Muted(t("appleHealth_demo")) } else {
                            Button(t("appleHealth_connect")) {
                                Task {
                                    let r = await patient.importMedicalRecords(label: t("appleHealth_title"))
                                    if case .failure(.NOTHING_FOUND) = r { healthEmpty = true; result = nil } else { healthEmpty = false; result = r }
                                }
                            }.buttonStyle(.borderedProminent)
                            if healthEmpty { Banner(text: t("appleHealth_empty")) }
                        }
                    }
                }
                if patient.isDemo { Banner(text: t("records_demoOnly")) } else {
                    Card(title: t("records_fileTitle")) {
                        Muted(t("records_fileBody"))
                        Button(t("records_fileButton")) { importing = true }.buttonStyle(.borderedProminent)
                    }
                    Card(title: t("records_reportTitle")) {
                        Muted(t("records_reportBody"))
                        TextField(t("records_reportTitleLabel"), text: $reportTitle).textFieldStyle(.roundedBorder)
                        TextEditor(text: $report).frame(minHeight: 120).overlay(RoundedRectangle(cornerRadius: 8).stroke(.quaternary))
                        Button(t("records_reportButton")) {
                            Task { result = await patient.readReport(report, title: reportTitle.isEmpty ? t("records_reportTitleDefault") : reportTitle) }
                        }.disabled(report.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
                Card(title: t("records_timelineTitle")) { Muted(t("records_timelineBody")); NavigationLink(t("records_timelineButton")) { TimelineView() } }
                if !patient.state.sources.isEmpty {
                    Card(title: t("records_sourcesTitle")) {
                        ForEach(Array(patient.state.sources.enumerated()), id: \.offset) { _, s in
                            Text(t("records_sourceLine", ["kind": key("records_source_\(s.kind.rawValue)"), "label": s.label, "count": s.facts]))
                        }
                    }
                }
            }.padding()
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json, .plainText, .data]) { r in
            guard case .success(let url) = r else { return }
            let ok = url.startAccessingSecurityScopedResource()
            defer { if ok { url.stopAccessingSecurityScopedResource() } }
            let text = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
            Task { result = await patient.importFhir(text, label: url.lastPathComponent) }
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
            if facts.isEmpty { Section { Banner(text: t("facts_empty")); NavigationLink(t("facts_addRecords")) { RecordsView() } } }
            else {
                Section {
                    Button(t("facts_confirmAll")) { patient.confirmAllFacts() }.buttonStyle(.borderedProminent).disabled(patient.counts.toReview == 0)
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
                if showMissing { ForEach(missing, id: \.self) { id in HStack { Text(factLabel(id)); Spacer(); Button(t("facts_add")) { editing = id } } } }
            }
        }
        .onAppear { zip = patient.state.travel?.zip ?? ""; radius = patient.state.travel?.radiusKm ?? 200 }
        .sheet(item: Binding(get: { editing.map(IdBox.init) }, set: { editing = $0?.id })) { box in FactEditor(id: box.id) }
    }
}

struct IdBox: Identifiable { let id: String }

struct FactRow: View {
    @Environment(PatientController.self) private var patient
    let fact: ForgedFact
    let onEdit: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(factLabel(fact.id)).font(.headline)
            Text(valueLabel(fact.id, fact.value)).font(.title3)
            if !fact.conflicts.isEmpty { Label(t("facts_statusConflict"), systemImage: "exclamationmark.triangle.fill").font(.caption) }
            else if fact.status == .CONFIRMED { Label(t("facts_statusConfirmed"), systemImage: "checkmark.circle.fill").font(.caption) }
            else { Label(t("facts_statusToReview"), systemImage: "questionmark.circle").font(.caption) }
            Muted("\(t("facts_source")): \(key("documents_\(fact.source.document.rawValue)"))\(fact.source.date.map { ", " + formatDate($0) } ?? "") · \(key("methods_\(fact.method.rawValue)"))")
            if let q = fact.source.quote, !q.isEmpty { Text("\(t("facts_quote")): “\(q)”").italic().font(.callout) }
            if !fact.conflicts.isEmpty {
                Text(t("facts_conflictTitle")).font(.subheadline.weight(.semibold))
                ForEach(Array(([fact.candidate] + fact.conflicts).enumerated()), id: \.offset) { _, c in
                    HStack { Text(valueLabel(fact.id, c.value)); Spacer(); Button(t("facts_useThis")) { patient.resolve(fact.id, c) }.buttonStyle(.bordered) }
                }
            }
            HStack {
                if fact.status != .CONFIRMED && fact.conflicts.isEmpty { Button(t("common_confirm")) { patient.confirm(fact.id) }.buttonStyle(.borderedProminent) }
                Button(t("common_edit"), action: onEdit).buttonStyle(.bordered)
                Button(t("common_remove"), role: .destructive) { patient.remove(fact.id) }.buttonStyle(.borderless)
            }
        }.padding(.vertical, 4)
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
                case .date?: TextField("YYYY-MM-DD", text: $text)
                default: TextField(t("facts_value") + (def?.unit.map { " (\($0))" } ?? ""), text: $text).keyboardType(.decimalPad)
                }
                if let error { Banner(text: error, tone: .error) }
            }
            .navigationTitle(t("facts_editTitle", ["fact": factLabel(id)]))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(t("common_cancel")) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button(t("common_save")) { save(def) } }
            }
            .onAppear {
                let v = patient.state.facts[id]?.value
                choice = v?.stringValue ?? (v.flatMap { if case .bool(let b) = $0 { return b ? "true" : "false" }; return nil })
                text = v?.finiteNumber.map(formatNumber) ?? v?.stringValue ?? ""
                picked = Set(v?.members ?? [])
                complete = patient.state.facts[id]?.candidate.complete == true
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
        case .date: value = (try? #/^\d{4}-\d{2}-\d{2}$/#.wholeMatch(in: text)) != nil ? .string(text) : nil
        case .integer, .number:
            if let n = Double(text.replacingOccurrences(of: ",", with: ".")), (def.minimum.map { n >= $0 } ?? true), (def.maximum.map { n <= $0 } ?? true), def.kind == .number || n.rounded() == n { value = .number(n) }
        }
        guard let value else {
            error = def.kind == .date ? t("facts_invalidDate") : t("facts_invalidNumber", ["min": formatNumber(def.minimum ?? 0), "max": formatNumber(def.maximum ?? 0)])
            return
        }
        patient.setValue(id, FactInput(value: value, complete: complete && def.kind == .set))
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
                            HStack { Text("• \(c.label)"); Spacer(); if r.courses.count > 1 { Button(t("timeline_split")) { timeline = splitCourse(tl, i, ci) } } }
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
                    Button(t("timeline_confirm")) { patient.applyTimeline(tl); saved = true }.buttonStyle(.borderedProminent)
                    if saved { Banner(text: t("timeline_confirmed"), tone: .success) }
                }
            } else { Banner(text: t("timeline_empty")) }
        }
        .onAppear { timeline = patient.timeline }
    }
}
