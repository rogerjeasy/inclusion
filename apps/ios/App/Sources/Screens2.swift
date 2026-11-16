// Results, trial page (Evidence Trail, burden, sites, Contact Kit, notes, problem report), Door Check,
// brief (print, encrypted share, answers), privacy and settings.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

struct ResultsView: View {
    @Environment(PatientController.self) private var patient
    @State private var showNot = false
    var body: some View {
        let results = patient.insights?.results
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section {
                Header(eyebrow: t("results_eyebrow"), title: t("results_title"), lede: t("results_lede"))
                Banner(text: t("common_onlyTeam"))
            }
            Section {
                if patient.programs.isEmpty { Banner(text: patient.trialsLoading ? t("trials_loading") : t("results_noTrials"), tone: .warning) }
                else if patient.counts.confirmed == 0 { Banner(text: t("results_noFacts")) }
                else if patient.running {
                    ProgressView()
                    switch patient.event {
                    case .rules(let n, let s)?: Muted(t("results_progressRules", ["trials": n, "shortlisted": s]))
                    case .judge(let d, let n, let src)?: Muted(t(src == .IN_CLOUD ? "results_progressJudgeCloud" : "results_progressJudge", ["done": d, "total": n]))
                    default: EmptyView()
                    }
                    Button(t("results_cancel")) { patient.cancelScreening() }
                } else {
                    Button(t(patient.state.lastScreening == nil ? "results_run" : "results_rerun")) { patient.runScreening() }.buttonStyle(.borderedProminent)
                }
                if let s = patient.stats {
                    if patient.isDemo {
                        if (s.prepared ?? 0) > 0 { Banner(text: t("results_demoSummary", ["trials": s.trials, "prepared": s.prepared ?? 0, "onDevice": s.judgedOnDevice]), tone: .success) }
                        else { Banner(text: t("results_demoNoPack"), tone: .warning) }
                    } else if s.rulesOnly { Banner(text: t("results_rulesOnly"), tone: .warning) }
                    else { Banner(text: t("results_doneSummary", ["trials": s.trials, "onDevice": s.judgedOnDevice, "inCloud": s.judgedInCloud, "unknown": s.unknown]), tone: .success) }
                }
                if let r = patient.state.lastScreening { Muted(t("results_lastRun", ["date": formatDate(r.at)])) }
            }
            if let results, let insights = patient.insights {
                if !results.excluded.isEmpty, patient.state.travel != nil { Muted(t("results_excluded", ["count": results.excluded.count])) }
                ForEach([MatchGroup.possibleMatch, .needsConversation], id: \.self) { g in
                    let trials = results.trials.filter { $0.group == g }
                    Section("\(key("groups_\(g.rawValue)")) (\(trials.count))") {
                        Muted(key("groupHelp_\(g.rawValue)"))
                        if g == .possibleMatch && trials.isEmpty {
                            Text(t("results_emptyTitle")).font(.headline)
                            ForEach(["results_emptyRadius", "results_emptyFacts", "results_emptyCalendar", "results_emptyTeam"], id: \.self) { Text("• " + t($0)) }
                        }
                        ForEach(trials.prefix(60), id: \.nctId) { r in TrialRow(result: r) }
                    }
                }
                Section(t("impact_title")) {
                    Muted(t("impact_lede"))
                    if insights.impacts.isEmpty { Muted(t("impact_none")) }
                    ForEach(insights.impacts.prefix(5), id: \.fact) { i in Text("• \(factLabel(i.fact)): \(t(i.settles == 1 ? "impact_settlesOne" : "impact_settlesOther", ["count": i.settles]))") }
                }
                Section(t("calendar_title")) {
                    Muted(t("calendar_lede"))
                    if insights.calendar.isEmpty { Muted(t("calendar_none")) }
                    ForEach(insights.calendar.prefix(8), id: \.nctId) { c in NavigationLink("\(c.nctId): \(t("calendar_entry", ["date": formatDate(c.date)]))") { TrialView(id: c.nctId) } }
                }
                if !insights.nearMisses.isEmpty {
                    Section(t("results_nearMisses")) {
                        Muted(t("results_nearMissesBody"))
                        ForEach(insights.nearMisses.prefix(8), id: \.nctId) { m in
                            NavigationLink("\(m.nctId): \(t(m.reason == .rescreened ? "results_nearMissRescreened" : "results_nearMissTime"))") { TrialView(id: m.nctId) }
                        }
                    }
                }
                let not = results.trials.filter { $0.group == .notAMatch }
                if !not.isEmpty {
                    Section {
                        Button(showNot ? t("results_hideNotMatch") : t("results_showNotMatch", ["count": not.count])) { showNot.toggle() }
                        if showNot { ForEach(not.prefix(80), id: \.nctId) { TrialRow(result: $0) } }
                    }
                }
            }
            Section { Muted(t("common_notAdvice")) }
        }
    }
}

struct TrialRow: View {
    @Environment(PatientController.self) private var patient
    let result: TrialResult
    var body: some View {
        let p = patient.programsById[result.nctId]
        NavigationLink { TrialView(id: result.nctId) } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack { GroupChip(group: result.group); if let ph = p?.phase.first { Text(key("phases_\(ph.rawValue)")).font(.caption) } }
                Text(p?.title ?? result.nctId).font(.headline)
                Muted(result.nctId + " · " + (result.distanceKm.map { t("common_km", ["km": formatNumber($0)]) } ?? t("common_noLocation")))
                if result.group == .needsConversation, !(result.openKey + result.openOther).isEmpty { Muted(t("results_open", ["count": (result.openKey + result.openOther).count])) }
                if result.group == .notAMatch, let span = result.criteria.first(where: { result.reasons.contains($0.id) })?.span {
                    Muted("\(t("results_reasons")): “\(span.prefix(140))”")
                }
                if patient.state.saved.contains(result.nctId) { Label(t("results_saved"), systemImage: "bookmark.fill").font(.caption) }
            }
        }
    }
}

func burdenValue(_ v: String) -> String {
    if let m = try? #/^EVERY_(\d+)_WEEKS$/#.wholeMatch(in: v) { return t("burden_everyWeeks", ["n": m.1]) }
    if let m = try? #/^RATIO_(\d+)_(\d+)$/#.wholeMatch(in: v) { return t("burden_ratio", ["a": m.1, "b": m.2]) }
    if let m = try? #/^(\d+)_MONTHS$/#.wholeMatch(in: v) { return t("burden_months", ["n": m.1]) }
    return key("burden_\(v)", v)
}

struct TrialView: View {
    @Environment(PatientController.self) private var patient
    @Environment(\.openURL) private var openURL
    let id: String
    @State private var open: String?
    @State private var note = ""
    @State private var share = Set<String>()
    @State private var category = ReportCategory.RULE
    @State private var comment = ""
    @State private var reportMsg: (String, Tone)?
    var body: some View {
        if let p = patient.programsById[id] {
            let r = patient.insights?.results.trials.first { $0.nctId == id }
            List {
                if patient.isDemo { Section { Synthetic() } }
                Section {
                    HStack { if let r { GroupChip(group: r.group) }; ForEach(p.phase, id: \.rawValue) { Text(key("phases_\($0.rawValue)")).font(.caption) } }
                    Text(p.title).font(.title2.weight(.semibold))
                    Muted(p.nctId)
                    Banner(text: t("common_onlyTeam"))
                    Button(t(patient.state.saved.contains(id) ? "results_unsave" : "results_save")) { patient.toggleSaved(id) }
                    Link(t("common_nctLink", ["id": id]), destination: URL(string: "https://clinicaltrials.gov/study/\(id)")!)
                }
                Section(t("trial_summary")) {
                    GlossaryText(text: p.plainSummary)
                    if let ph = p.phase.first { Muted(key("phaseHelp_\(ph.rawValue)")) }
                }
                if let r {
                    Section(t("trial_checklist")) {
                        Muted(t("trial_checklistLede"))
                        ForEach(r.criteria, id: \.id) { c in
                            let label = c.outcome == .pass ? ("checkmark.circle.fill", t("trial_pass")) : c.outcome == .fail ? ("xmark.circle.fill", t("trial_fail")) : ("questionmark.circle", t("trial_open"))
                            VStack(alignment: .leading, spacing: 4) {
                                Button { open = open == c.id ? nil : c.id } label: {
                                    HStack(alignment: .top) {
                                        Label(label.1, systemImage: label.0).font(.caption.weight(.semibold)).frame(width: 110, alignment: .leading)
                                        Text(p.soft.first { $0.id == c.id }?.plainQuestion ?? String(c.span.prefix(160)))
                                    }
                                }.buttonStyle(.plain)
                                if open == c.id {
                                    Text("\(t("trial_rule")): “\(c.span)”").italic().font(.footnote)
                                    if c.source == .soft { Muted(t("trial_softLabel")) }
                                    ForEach(c.facts, id: \.self) { f in
                                        let fact = patient.state.facts[f].flatMap { $0.status == .CONFIRMED ? $0 : nil }
                                        Muted("\(factLabel(f)): " + (fact.map { valueLabel(f, $0.value) + " · " + key("documents_\($0.source.document.rawValue)") + ($0.source.quote.map { " “\($0)”" } ?? "") } ?? t("trial_noFact")))
                                    }
                                    ForEach(c.unknownReasons, id: \.self) { Muted(key("trial_unknownReasons_\($0.rawValue)")) }
                                }
                            }
                        }
                    }
                }
                Section(t("trial_burden")) {
                    if p.burden.isEmpty { Muted(t("trial_burdenNone")) } else {
                        Muted(t("trial_burdenNote"))
                        ForEach(p.burden, id: \.item) { b in Text("• \(key("burden_\(b.item)")): \(burdenValue(b.value))") }
                    }
                }
                Section(t("trial_sitesNearest")) {
                    let nearest = r?.nearestSite.flatMap { $0 < p.sites.count ? p.sites[$0] : nil }
                    let sites = ([nearest].compactMap { $0 } + p.sites.filter { $0.status.rawValue == "RECRUITING" && $0 != nearest }).prefix(5)
                    ForEach(Array(sites.enumerated()), id: \.offset) { _, s in
                        VStack(alignment: .leading) {
                            Text(s.facility).font(.headline)
                            Muted([s.city, s.state].compactMap { $0 }.joined(separator: ", ") + " · " + key("trial_siteStatus_\(s.status.rawValue)"))
                            if let phone = s.contact?.phone, let url = URL(string: "tel:\(phone.filter { "+0123456789".contains($0) })") { Link(t("trial_contactPhone", ["phone": phone]), destination: url) }
                        }
                    }
                    if let u = p.lastUpdated { Muted(t("trial_stale", ["date": formatDate(u)])) }
                }
                Section(t("trial_contact")) {
                    Muted(t("trial_contactLede"))
                    let confirmed = patient.state.facts.values.filter { $0.status == .CONFIRMED }.sorted { (FactCatalog.def($0.id)?.n ?? 0) < (FactCatalog.def($1.id)?.n ?? 0) }
                    ForEach(confirmed.prefix(12), id: \.id) { f in
                        Toggle("\(factLabel(f.id)): \(valueLabel(f.id, f.value))", isOn: Binding(get: { share.contains(f.id) }, set: { if $0 { share.insert(f.id) } else { share.remove(f.id) } }))
                    }
                    let body = ([t("trial_contactIntro", ["id": p.nctId, "title": p.title])] + (share.isEmpty ? [] : ["", t("trial_contactFacts")])
                                + share.sorted().compactMap { fid in patient.state.facts[fid].map { "- \(factLabel(fid)): \(valueLabel(fid, $0.value))" } } + ["", t("trial_contactOutro")]).joined(separator: "\n")
                    // Only a strict plain address is used, never anything else from registry data.
                    if let email = p.sites.compactMap({ $0.contact?.email }).first(where: { (try? #/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/#.wholeMatch(in: $0)) != nil }) {
                        Muted(email)
                        Button(t("trial_contactEmail")) {
                            var c = URLComponents(); c.scheme = "mailto"; c.path = email
                            c.queryItems = [URLQueryItem(name: "subject", value: t("trial_contactSubject", ["id": p.nctId])), URLQueryItem(name: "body", value: body)]
                            if let u = c.url { openURL(u) }
                        }
                    }
                    Text(t("trial_contactScript")).font(.subheadline.weight(.semibold))
                    Muted(body)
                }
                Section(t("trial_notes")) {
                    TextEditor(text: $note).frame(minHeight: 80).onChange(of: note) { _, v in patient.setTrialNote(id, v) }
                    Muted(t("trial_notesHint"))
                }
                Section(t("trial_report")) {
                    Muted(t("trial_reportBody"))
                    Picker(t("trial_reportCategory"), selection: $category) {
                        Text(t("trial_reportRule")).tag(ReportCategory.RULE); Text(t("trial_reportSite")).tag(ReportCategory.SITE); Text(t("trial_reportOther")).tag(ReportCategory.OTHER)
                    }
                    TextField(t("trial_reportComment"), text: $comment)
                    Button(t("trial_reportSend")) {
                        Task {
                            do { try await patient.sendReport(id, category, comment); comment = ""; reportMsg = (t("trial_reportSent"), .success) }
                            catch { reportMsg = (t("trial_reportFailed"), .error) }
                        }
                    }
                    if let (m, tone) = reportMsg { Banner(text: m, tone: tone) }
                }
            }
            .onAppear { note = patient.state.trialNotes[id] ?? "" }
        } else {
            Banner(text: t("trial_notFound"), tone: .warning).padding()
        }
    }
}

// MARK: - Door Check

struct DoorCheckView: View {
    @Environment(PatientController.self) private var patient
    @State private var drug = ""
    @State private var newLine = true
    @State private var result: DoorCheckSummary?
    @State private var unknown = false
    @State private var added = false
    private let classes = ["ADC_TOPO1", "ADC_OTHER", "PD1_PDL1_INHIBITOR", "CDK46_INHIBITOR", "PLATINUM", "TAXANE", "ANTI_HER2_ANTIBODY", "EGFR_TKI", "PARP_INHIBITOR", "INVESTIGATIONAL"]
    private func check(_ q: DoorCheckQuery) { added = false; result = patient.doorCheck(q, newLine: newLine); unknown = result == nil }
    var body: some View {
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section { Header(eyebrow: t("door_eyebrow"), title: t("door_title"), lede: t("door_lede")) }
            if patient.insights == nil { Section { Banner(text: t("door_needResults")) } } else {
                Section {
                    TextField(t("door_drug"), text: $drug)
                    Muted(t("door_drugHint"))
                    Toggle(t("door_newLine"), isOn: $newLine)
                    Button(t("door_check")) { check(.drug(drug)) }.disabled(drug.trimmingCharacters(in: .whitespaces).isEmpty)
                    if unknown { Banner(text: t("door_unknownDrug"), tone: .warning) }
                }
                Section(t("door_orClass")) { ForEach(classes, id: \.self) { c in Button(key("values_\(c)", c)) { check(.therapyClass(c)) } } }
                if let r = result {
                    Section(t("door_resultTitle", ["drug": key("values_\(r.label)", r.label)])) {
                        Text(r.closes.isEmpty ? t("door_closesNone") : t("door_closes", ["count": r.closes.count, "total": r.before])).font(.headline)
                        ForEach(r.closes, id: \.nctId) { i in DoorItem(item: i) }
                        Text(r.opens.isEmpty ? t("door_opensNone") : t("door_opens", ["count": r.opens.count])).font(.headline)
                        ForEach(r.opens, id: \.nctId) { i in DoorItem(item: i) }
                        if r.shifts > 0 { Muted(t("door_shifts", ["count": r.shifts])) }
                        Banner(text: t("door_talk"))
                        Button(t("door_addToBrief")) { patient.rememberDoorCheck(r); added = true }
                        if added { Banner(text: t("door_added"), tone: .success) }
                    }
                }
            }
            Section { Muted(t("common_notAdvice")) }
        }
    }
}

struct DoorItem: View {
    let item: DoorCheckItem
    var body: some View {
        VStack(alignment: .leading) {
            Text("\(item.title) (\(item.nctId))")
            if let s = item.spans.first { Text("\(t("door_because")) “\(s.prefix(200))”").italic().font(.footnote) }
        }
    }
}

// MARK: - Brief

struct BriefView: View {
    @Environment(PatientController.self) private var patient
    @State private var message: (String, Tone)?
    @State private var checked = false
    private func link(_ s: SharedBrief) -> String { "https://inclusion-2fd28-app.web.app/b/\(s.id)#\(s.key)" }
    var body: some View {
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section { Header(eyebrow: t("brief_eyebrow"), title: t("brief_title"), lede: t("brief_lede")) }
            if let insights = patient.insights {
                let known = Set(patient.state.facts.values.filter { $0.status == .CONFIRMED }.map(\.id))
                let questions = careTeamQuestions(insights.results, insights.impacts, known: known)
                Section(t("brief_questions")) {
                    Muted(t("brief_questionsLede"))
                    if questions.isEmpty { Muted(t("brief_noQuestions")) }
                    ForEach(questions, id: \.fact) { q in
                        VStack(alignment: .leading) {
                            Text(t("brief_question", ["fact": factLabel(q.fact)]))
                            Muted(q.settles > 0 ? t("brief_questionSettles", ["count": q.settles]) : t("brief_questionOpenIn", ["count": q.openIn ?? 0]))
                        }
                    }
                    Button(t("brief_printBrief")) { printBrief(questions: questions) }
                }
                Section(t("brief_share")) {
                    Muted(t("brief_shareLede"))
                    Button(t("brief_shareButton")) {
                        Task {
                            do { let s = try await patient.shareBrief(); message = (t("brief_shareCreated", ["date": formatDate(s.expiresAt)]), .success) }
                            catch { message = (t("brief_shareFailed"), .error) }
                        }
                    }
                    if let (m, tone) = message { Banner(text: m, tone: tone) }
                }
                if !patient.state.shares.isEmpty {
                    Section(t("brief_shares")) {
                        ForEach(patient.state.shares, id: \.id) { s in
                            VStack(alignment: .leading, spacing: 4) {
                                Muted(t("brief_shareLine", ["date": formatDate(s.createdAt), "expires": formatDate(s.expiresAt)]))
                                ShareLink(t("brief_linkLabel"), item: URL(string: link(s))!)
                            }
                        }
                        Button(t("brief_checkAnswers")) { Task { await patient.checkAnswers(); checked = true } }
                        if checked && patient.answers.isEmpty { Muted(t("brief_answersNone")) }
                    }
                }
                if !patient.answers.isEmpty {
                    Section(t("brief_answersTitle")) {
                        Muted(t("brief_answersLede"))
                        ForEach(Array(patient.answers.enumerated()), id: \.offset) { _, set in
                            if let n = set.reply.note { Text("\(t("brief_clinicianNote")): \(n)").italic() }
                            ForEach(Array(set.reply.answers.enumerated()), id: \.offset) { _, a in
                                HStack {
                                    Text(t("brief_answerLine", ["fact": factLabel(a.fact), "value": valueLabel(a.fact, a.value)]))
                                    Spacer()
                                    let done = patient.state.facts[a.fact].map { $0.method == .CARE_TEAM && $0.value == a.value } ?? false
                                    if done { Label(t("brief_approved"), systemImage: "checkmark") } else { Button(t("brief_approve")) { patient.applyAnswer(set.share, a) } }
                                }
                            }
                            Button(t("brief_rescreen")) { patient.markReviewed(set.share); patient.runScreening() }
                        }
                    }
                }
            } else { Section { Banner(text: t("brief_noBrief")) } }
        }
    }

    /// The printable Oncologist Brief, built on the device; printing never sends it to Inclusion.
    private func printBrief(questions: [BriefQuestion]) {
        let esc = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
        let facts = patient.state.facts.values.filter { $0.status == .CONFIRMED }.sorted { (FactCatalog.def($0.id)?.n ?? 0) < (FactCatalog.def($1.id)?.n ?? 0) }
        var html = "<h1>\(esc(t("brief_briefTitle")))</h1><p>\(esc(t("brief_briefFor", ["date": formatDate(ISO8601DateFormatter().string(from: Date()))])))</p>"
        html += "<h2>\(esc(t("brief_briefFacts")))</h2><ul>" + facts.map { "<li>\(esc(factLabel($0.id))): \(esc(valueLabel($0.id, $0.value)))</li>" }.joined() + "</ul>"
        html += "<h2>\(esc(t("brief_questions")))</h2><ol>" + questions.map { "<li>\(esc(t("brief_question", ["fact": factLabel($0.fact)])))</li>" }.joined() + "</ol>"
        html += "<h2>\(esc(t("brief_briefTrials")))</h2>"
        for r in (patient.insights?.results.trials ?? []).filter({ $0.group != .notAMatch }).prefix(15) {
            if let p = patient.programsById[r.nctId] { html += "<p><b>\(esc(p.title))</b> (\(r.nctId)) · \(esc(key("groups_\(r.group.rawValue)")))</p>" }
        }
        html += "<p><i>\(esc(t("brief_briefDisclaimer")))</i></p>"
        let c = UIPrintInteractionController.shared
        c.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
        c.present(animated: true)
    }
}

// MARK: - Privacy and settings

struct PrivacyView: View {
    @Environment(PatientController.self) private var patient
    @State private var confirmCloud = false
    @State private var showLeaves = false
    @State private var confirmWipe = false
    @State private var wiped = false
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
                Button(t("privacy_whatLeaves")) { showLeaves.toggle() }
                if showLeaves { Muted(t("privacy_whatLeavesLede")); Text(patient.summary?.text ?? "").font(.caption.monospaced()) }
            }
            Section(t("privacy_modelTitle")) {
                switch patient.modelAvailability {
                case .available?: Text(t("privacy_modelAvailable"))
                case .downloadable?: Text(t("privacy_modelDownloadable"))
                case .downloading?: Text(t("privacy_modelDownloading"))
                case .unsupported?: Text(t("privacy_modelUnsupported"))
                default: Text(t("privacy_modelUnavailable"))
                }
                Button(t("privacy_modelCheck")) { Task { await patient.refreshModel() } }
            }
            Section(t("privacy_ledgerTitle")) {
                Muted(t("privacy_ledgerLede"))
                let l = patient.ledger
                Text(t("privacy_ledgerSummary", ["onDevice": l.filter { $0.purpose == .MODEL_ON_DEVICE }.count, "patient": l.filter(\.carriesPatientData).count, "public": l.filter { $0.dataClass == .PUBLIC }.count])).font(.headline)
                if l.isEmpty { Muted(t("privacy_ledgerEmpty")) }
                ForEach(l.prefix(40), id: \.id) { e in
                    VStack(alignment: .leading) {
                        Text(key("privacy_purposes_\(e.purpose.rawValue)"))
                        Muted("\(formatDate(e.at)) · \(e.host) · \(key("privacy_classes_\(e.dataClass.rawValue)")) · \(e.bytesOut) / \(e.bytesIn) B")
                    }
                }
            }
            Section(t("privacy_airplaneTitle")) { Muted(t("privacy_airplaneBody")) }
            Section(t("privacy_wipeTitle")) {
                Muted(t("privacy_wipeBody"))
                Button(t("privacy_wipeButton"), role: .destructive) { confirmWipe = true }
                if wiped { Banner(text: t("privacy_wiped"), tone: .success) }
                Picker(t("privacy_autoWipe"), selection: Binding(get: { patient.state.autoWipeDays ?? 0 }, set: { patient.setAutoWipe($0 == 0 ? nil : $0) })) {
                    Text(t("privacy_autoWipeNever")).tag(0)
                    ForEach([7, 30, 90], id: \.self) { Text(t("privacy_autoWipeDays", ["days": $0])).tag($0) }
                }
            }
        }
        .task { await patient.refreshModel() }
        .alert(t("privacy_dialConfirmTitle"), isPresented: $confirmCloud) {
            Button(t("privacy_dialConfirm")) { patient.setPrivacy(.CLOUD_BACKUP) }
            Button(t("common_cancel"), role: .cancel) {}
        } message: { Text(t("privacy_dialConfirmBody")) }
        .alert(t("privacy_wipeTitle"), isPresented: $confirmWipe) {
            Button(t("privacy_wipeButton"), role: .destructive) { Task { await patient.wipe(); wiped = true } }
            Button(t("common_cancel"), role: .cancel) {}
        } message: { Text(t("privacy_wipeConfirm")) }
    }
}

struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @AppStorage("theme") private var theme = "system"
    var body: some View {
        List {
            Section(t("preferences_language")) {
                Muted(t("preferences_deviceLanguage", ["language": Locale.current.localizedString(forLanguageCode: Locale.current.language.languageCode?.identifier ?? "en") ?? ""]))
                Button(t("preferences_language")) { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }
            }
            Section(t("preferences_appearance")) {
                Picker(t("preferences_appearance"), selection: $theme) {
                    Text(t("preferences_themeSystem")).tag("system"); Text(t("preferences_themeLight")).tag("light"); Text(t("preferences_themeDark")).tag("dark")
                }.pickerStyle(.inline)
            }
            Section {
                if app.user?.anonymous == true {
                    Button(t("demo_restart")) { Task { _ = try? await app.auth.startDemo() } }
                    Button(t("demo_end")) { Task { await app.auth.endDemo() } }
                } else {
                    if let e = app.user?.email { Muted(e) }
                    Button(t("auth_signOut")) { Task { await app.auth.signOut() } }
                }
            }
            Section { Muted(t("footer_license")); Muted(t("footer_disclaimer")) }
        }
    }
}
