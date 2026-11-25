// Results, trial page (Amendment Watch, Evidence Trail, burden, sites, Trial Q&A, Contact Kit,
// notes, problem report), Door Check and the brief (PDF, encrypted share, answers).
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
            // Doors: the section's other screens (browse, saved, Door Check, Crossroads, glossary).
            Section { ForEach(WorkspaceTab.doors.links, id: \.self) { ScreenLink(screen: $0) } }
            Section {
                if patient.programs.isEmpty { Banner(text: patient.trialsLoading ? t("trials_loading") : t("results_noTrials"), tone: .warning) }
                else if patient.counts.confirmed == 0 {
                    Text(t(patient.counts.toReview > 0 ? "empty_resultsReviewTitle" : "empty_resultsTitle")).font(.headline)
                    Muted(t(patient.counts.toReview > 0 ? "empty_resultsReviewBody" : "empty_resultsBody"))
                    NavigationLink(t("empty_reviewFacts")) { FactsView() }
                }
                else if patient.running {
                    ProgressView().accessibilityLabel(t("common_loading"))
                    switch patient.event {
                    case .rules(let n, let s)?: Muted(t("results_progressRules", ["trials": t(n == 1 ? "results_progressRulesTrialsOne" : "results_progressRulesTrialsOther", ["count": n]), "shortlisted": t(s == 1 ? "results_progressRulesShortlistedOne" : "results_progressRulesShortlistedOther", ["count": s])]))
                    case .judge(let d, let n, let src)?: Muted(t(src == .IN_CLOUD ? "results_progressJudgeCloud" : "results_progressJudge", ["done": d, "total": n]))
                    default: EmptyView()
                    }
                    Button(t("results_cancel")) { patient.cancelScreening() }.tapTarget()
                } else {
                    if patient.state.screeningPending { Banner(text: t("ios_resume_paused")) }
                    Button(t(patient.state.lastScreening == nil ? "results_run" : "results_rerun")) { patient.runScreening() }.buttonStyle(.borderedProminent).tapTarget()
                }
                if let s = patient.stats {
                    Banner(text: t(s.trials == 1 ? "results_checkedTrialsOne" : "results_checkedTrialsOther", ["count": formatNumber(Double(s.trials))]), tone: .success)
                    if patient.isDemo && (s.prepared ?? 0) == 0 { Banner(text: t(s.packMissing == true ? "results_demoPackMissing" : "results_demoNoPack"), tone: .warning) }
                    if s.rulesOnly { Banner(text: t("results_rulesOnly"), tone: .warning) }
                }
                if let r = patient.state.lastScreening { Muted(t("results_lastRun", ["date": formatDate(r.at)])) }
            }
            if let s = patient.stats, !patient.running { RouteSummary(stats: s, isDemo: patient.isDemo) }
            if let results, let insights = patient.insights {
                if !results.excluded.isEmpty, patient.state.travel != nil { Muted(t(results.excluded.count == 1 ? "results_excludedOne" : "results_excludedOther", ["count": results.excluded.count])) }
                // MAT-10: the published, deterministic order.
                Section {
                    DisclosureGroup(t("results_whyOrder")) { Text(t("results_whyOrderBody")).font(.callout) }
                }
                ForEach([MatchGroup.possibleMatch, .needsConversation], id: \.self) { g in
                    let trials = results.trials.filter { $0.group == g }
                    let byId = Dictionary(trials.map { ($0.nctId, $0) }, uniquingKeysWith: { a, _ in a })
                    Section("\(key("groups_\(g.rawValue)")) (\(trials.count))") {
                        Muted(key("groupHelp_\(g.rawValue)"))
                        if g == .possibleMatch && trials.isEmpty {
                            Text(t("results_emptyTitle")).font(.headline)
                            ForEach(["results_emptyRadius", "results_emptyFacts", "results_emptyCalendar", "results_emptyTeam"], id: \.self) { Text("• " + t($0)) }
                        }
                        // TRI-08: near-duplicate studies read as one family that opens.
                        ForEach(collapseFamilies(trials.prefix(60).map(\.nctId), patient.programsById)) { row in
                            switch row {
                            case .trial(let id): if let r = byId[id] { TrialRow(result: r) }
                            case .family(_, let label, let members): FamilyRow(label: label, members: members.compactMap { byId[$0] })
                            }
                        }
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
                    ForEach(insights.calendar.prefix(8), id: \.nctId) { c in CalendarRow(entry: c) }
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
                        Button(showNot ? t("results_hideNotMatch") : t(not.count == 1 ? "results_showNotMatchOne" : "results_showNotMatchOther", ["count": not.count])) { showNot.toggle() }.tapTarget()
                        if showNot { ForEach(not.prefix(80), id: \.nctId) { TrialRow(result: $0) } }
                    }
                }
            }
            Section { Muted(t("common_notAdvice")) }
        }
    }
}

struct FamilyRow: View {
    let label: String?
    let members: [TrialResult]
    @State private var open = false
    var body: some View {
        DisclosureGroup(isExpanded: $open) {
            ForEach(members, id: \.nctId) { TrialRow(result: $0) }
        } label: {
            Label(label.map { t("ios_families_row", ["label": $0, "count": members.count]) } ?? t("ios_families_unnamed", ["count": members.count]), systemImage: "square.stack.3d.up")
                .accessibilityHint(open ? t("ios_families_hide") : t("ios_families_show"))
        }
    }
}

/// MAT-07: "Possible from 3 Dec", with an optional reminder that names no trial on the lock screen.
struct CalendarRow: View {
    @Environment(PatientController.self) private var patient
    let entry: CalendarEntry
    @State private var message: (String, Tone)?
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            NavigationLink { TrialView(id: entry.nctId) } label: {
                VStack(alignment: .leading) {
                    Text(patient.programsById[entry.nctId]?.title ?? entry.nctId).multilineTextAlignment(.leading)
                    Muted("\(entry.nctId) · \(t("calendar_entry", ["date": formatDate(entry.date)]))")
                }
            }
            if patient.state.reminders[entry.nctId] != nil {
                Button(t("ios_notify_reminderCancel")) { Task { await patient.cancelReminder(entry.nctId); message = nil } }.tapTarget()
            } else if reminder(nctId: entry.nctId, date: entry.date, today: patient.today, body: "") != nil {
                Button { Task { await remind() } } label: { Label(t("ios_notify_remind"), systemImage: "bell") }.tapTarget()
            }
            if let (m, tone) = message { Banner(text: m, tone: tone) }
        }
    }

    private func remind() async {
        switch await patient.setReminder(entry.nctId, date: entry.date) {
        case .set(let day): message = (t("ios_notify_reminderSet", ["date": formatDate(day)]), .success)
        case .denied: message = (t("ios_notify_reminderDenied"), .warning)
        case .tooLate: message = nil
        case .failed: message = (t("ios_notify_reminderFailed"), .error)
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
                if result.group == .needsConversation, !(result.openKey + result.openOther).isEmpty { Muted(t((result.openKey + result.openOther).count == 1 ? "results_openOne" : "results_openOther", ["count": (result.openKey + result.openOther).count])) }
                if result.group == .notAMatch, let span = result.criteria.first(where: { result.reasons.contains($0.id) })?.span {
                    Muted("\(t("results_reasons")): “\(span.prefix(140))”")
                }
                if p.flatMap(amendment) != nil { Label(t("ios_amend_changed"), systemImage: "arrow.triangle.2.circlepath").font(.caption) }
                if patient.state.saved.contains(result.nctId) { Label(t("results_saved"), systemImage: "bookmark.fill").font(.caption) }
            }
            .accessibilityElement(children: .combine)
        }
    }
}

func burdenValue(_ v: String) -> String {
    if let m = try? #/^EVERY_(\d+)_WEEKS$/#.wholeMatch(in: v) { return t(m.1 == "1" ? "burden_everyWeeksOne" : "burden_everyWeeksOther", ["n": m.1]) }
    if let m = try? #/^RATIO_(\d+)_(\d+)$/#.wholeMatch(in: v) { return t("burden_ratio", ["a": m.1, "b": m.2]) }
    if let m = try? #/^(\d+)_MONTHS$/#.wholeMatch(in: v) { return t(m.1 == "1" ? "burden_monthsOne" : "burden_monthsOther", ["n": m.1]) }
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
                    Text(p.title).font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Muted(p.nctId)
                    Banner(text: t("common_onlyTeam"))
                    Button(t(patient.state.saved.contains(id) ? "results_unsave" : "results_save")) { patient.toggleSaved(id) }.tapTarget()
                    Link(t("common_nctLink", ["id": id]), destination: URL(string: "https://clinicaltrials.gov/study/\(id)")!)
                }
                if let a = amendment(p) { AmendmentSection(amendment: a, group: r?.group) }
                Section(t("trial_summary")) {
                    GlossaryText(text: p.plainSummary)
                    if let ph = p.phase.first { Muted(key("phaseHelp_\(ph.rawValue)")) }
                }
                if let r {
                    Section(t("trial_checklist")) {
                        Muted(t("trial_checklistLede"))
                        ForEach(r.criteria, id: \.id) { c in CriterionRow(program: p, criterion: c, open: $open) }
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
                            if let phone = s.contact?.phone, let url = URL(string: "tel:\(phone.filter { "+0123456789".contains($0) })") {
                                Button(t("trial_contactPhone", ["phone": phone])) { patient.countImpact(.contact_tap); openURL(url) }.tapTarget()
                            }
                        }
                    }
                    // TRI-07: sites not recruiting yet or closed, and a listing over a year old.
                    let closed = p.sites.filter { $0.status.rawValue != "RECRUITING" }.count
                    if closed > 0 { Muted(t("ios_trial_sitesClosed", ["count": closed])) }
                    if let u = p.lastUpdated, isListingStale(u, today: patient.today) { Banner(text: t("trial_stale", ["date": formatDate(u)]), tone: .warning) }
                }
                TrialQaSection(nctId: id)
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
                            if let u = c.url { patient.countImpact(.contact_tap); openURL(u) }
                        }.tapTarget()
                    }
                    Text(t("trial_contactScript")).font(.subheadline.weight(.semibold))
                    Muted(body)
                }
                Section(t("trial_notes")) {
                    TextEditor(text: $note).frame(minHeight: 80).onChange(of: note) { _, v in patient.setTrialNote(id, v) }.accessibilityLabel(t("trial_notes"))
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
                    }.tapTarget()
                    if let (m, tone) = reportMsg { Banner(text: m, tone: tone) }
                }
            }
            .onAppear { note = patient.state.trialNotes[id] ?? "" }
        } else {
            Banner(text: t("trial_notFound"), tone: .warning).padding()
        }
    }
}

/// Evidence Trail (MAT-05): the rule, the fact it used, and that fact's source.
struct CriterionRow: View {
    @Environment(PatientController.self) private var patient
    let program: CriteriaProgram
    let criterion: CriterionResult
    @Binding var open: String?
    var body: some View {
        let c = criterion
        let label = c.outcome == .pass ? ("checkmark.circle.fill", t("trial_pass")) : c.outcome == .fail ? ("xmark.circle.fill", t("trial_fail")) : ("questionmark.circle", t("trial_open"))
        let question = program.soft.first { $0.id == c.id }?.plainQuestion ?? String(c.span.prefix(160))
        VStack(alignment: .leading, spacing: 4) {
            Button { open = open == c.id ? nil : c.id } label: {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .top) { Label(label.1, systemImage: label.0).font(.caption.weight(.semibold)).fixedSize(); Text(question) }
                    VStack(alignment: .leading, spacing: 2) { Label(label.1, systemImage: label.0).font(.caption.weight(.semibold)); Text(question) }
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(label.1): \(question)")
            .accessibilityAddTraits(open == c.id ? .isSelected : [])
            if open == c.id {
                Text("\(t("trial_rule")): “\(c.span)”").italic().font(.footnote)
                if c.source == .soft, let soft = program.soft.first(where: { $0.id == c.id }) { AnsweredBy(qhash: soft.qhash) }
                ForEach(c.facts, id: \.self) { f in
                    let fact = patient.state.facts[f].flatMap { $0.status == .CONFIRMED ? $0 : nil }
                    Muted("\(factLabel(f)): " + (fact.map { valueLabel(f, $0.value) + " · " + key("documents_\($0.source.document.rawValue)") + ($0.source.quote.map { " “\($0)”" } ?? "") } ?? t("trial_noFact")))
                }
                ForEach(c.unknownReasons, id: \.self) { Muted(key("trial_unknownReasons_\($0.rawValue)")) }
            }
        }
    }
}

/// Hybrid routing, made visible: how many answers each rung of the ladder gave in this screening
/// (rules, prepared in advance, this device, a family device, the cloud) and how many stay open.
struct RouteSummary: View {
    let stats: ScreeningStats
    let isDemo: Bool
    struct Row: Identifiable {
        let id: String, icon: String, label: String, count: Int
    }

    var rows: [Row] {
        var out = [Row(id: "rules", icon: sourceIcon(.RULES), label: t("results_routeRules"), count: stats.settledByRules)]
        if isDemo { out.append(Row(id: "prepared", icon: sourceIcon(.PREPARED), label: t("results_routePrepared"), count: stats.prepared ?? 0)) }
        out.append(Row(id: "device", icon: sourceIcon(.ON_DEVICE), label: t("results_routeDevice"), count: stats.judgedOnDevice))
        if let family = stats.judgedOnFamily, family > 0 {
            out.append(Row(id: "family", icon: sourceIcon(.FAMILY_DEVICE), label: t("results_routeFamily"), count: family))
        }
        out.append(Row(id: "cloud", icon: sourceIcon(.IN_CLOUD), label: t("results_routeCloud"), count: stats.judgedInCloud))
        out.append(Row(id: "open", icon: "circle.dashed", label: t("results_routeOpen"), count: stats.unknown))
        return out
    }

    var body: some View {
        let retried = stats.retriedInCloud ?? 0
        Section(t("results_routeTitle")) {
            ForEach(rows) { r in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Label(r.label, systemImage: r.icon)
                    Spacer(minLength: 8)
                    Text(formatNumber(Double(r.count))).fontWeight(.semibold).monospacedDigit()
                }
                .foregroundStyle(r.count == 0 ? .secondary : .primary)
                .accessibilityElement(children: .combine)
            }
            if retried > 0 {
                Muted(t(retried == 1 ? "results_routeRetriedOne" : "results_routeRetriedOther", ["count": formatNumber(Double(retried))]))
            }
            NavigationLink(t("results_routeLedger")) { PrivacyView() }
        }
    }
}

/// The SF Symbol for where an answer came from (never the only signal: the label says it too).
func sourceIcon(_ s: VerdictSource) -> String {
    switch s {
    case .RULES: "checklist"
    case .PREPARED: "sparkles"
    case .ON_DEVICE: "iphone"
    case .FAMILY_DEVICE: "person.2"
    case .IN_CLOUD: "cloud"
    }
}

/// The source line on a soft question in the Evidence Trail: where its answer came from.
struct AnsweredBy: View {
    @Environment(PatientController.self) private var patient
    let qhash: String
    var body: some View {
        if patient.state.verdicts[qhash] != nil {
            let by = patient.state.verdictBy[qhash]
            Label(by.map { t("trial_answeredBy_\($0.rawValue)", ["model": patient.state.preparedBy ?? "AI"]) } ?? t("trial_softLabel"),
                  systemImage: by.map(sourceIcon) ?? "sparkles")
                .font(.callout).foregroundStyle(.secondary)
        }
    }
}

/// TRI-06: changed on {date}, each rule before and after, and whether this person's group changed.
struct AmendmentSection: View {
    @Environment(PatientController.self) private var patient
    let amendment: Amendment
    let group: MatchGroup?
    var body: some View {
        Section {
            Label(amendment.changedOn.map { t("ios_amend_changedOn", ["date": formatDate($0)]) } ?? t("ios_amend_changed"), systemImage: "arrow.triangle.2.circlepath")
                .font(.headline)
            if let group {
                let before = patient.state.previousGroups.map { $0[amendment.nctId] }
                switch before {
                case nil: EmptyView()
                case .some(nil): Muted(t("ios_amend_groupNew", ["group": groupName(group)]))
                case .some(let from?) where from == group: Muted(t("ios_amend_groupSame", ["group": groupName(group)]))
                case .some(let from?): Text(t("ios_amend_groupChanged", ["from": groupName(from), "to": groupName(group)])).font(.callout.weight(.semibold))
                }
            }
            ForEach(Array(amendment.changes.enumerated()), id: \.offset) { _, c in
                VStack(alignment: .leading, spacing: 4) {
                    Text(t(c.kind == .added ? "ios_amend_added" : c.kind == .removed ? "ios_amend_removed" : "ios_amend_changedRule")).font(.subheadline.weight(.semibold))
                    if let b = c.before { Text(t("ios_amend_before", ["text": b])).font(.footnote).strikethrough(c.kind != .added) }
                    if let a = c.after { Text(t("ios_amend_after", ["text": a])).font(.footnote) }
                }
                .accessibilityElement(children: .combine)
            }
            if amendment.sitesChanged > 0 { Muted(t("ios_amend_sites", ["count": amendment.sitesChanged])) }
            Muted(t("common_onlyTeam"))
        }
    }
}

/// TRI-10: one question about this trial, answered on this device from its public text only.
struct TrialQaSection: View {
    @Environment(PatientController.self) private var patient
    let nctId: String
    @State private var question = ""
    @State private var answer: DeviceAnswer<QaResult>?
    @State private var busy = false
    var body: some View {
        Section(t("qa_title")) {
            if !patient.settings.featureTrialQa { TurnedOff() } else {
                Muted(t("qa_lede"))
                TextField(t("qa_label"), text: $question, prompt: Text(t("qa_hint")), axis: .vertical).lineLimit(1...4)
                Muted(t("qa_examples"))
                ButtonRow {
                    ForEach(["qa_exampleVisits", "qa_examplePlacebo", "qa_exampleBiopsy"], id: \.self) { k in
                        Button(t(k)) { question = t(k) }.buttonStyle(.bordered).tapTarget()
                    }
                }
                Button { Task { busy = true; answer = await patient.askTrial(nctId, question); busy = false } } label: {
                    if busy { ProgressView() } else { Text(t("qa_ask")) }
                }
                .buttonStyle(.borderedProminent).disabled(busy || question.trimmingCharacters(in: .whitespaces).count < 3).tapTarget()
                switch answer {
                case .ok(.answer(let text, let cites))?:
                    VStack(alignment: .leading, spacing: 6) {
                        Text(t("qa_answerLabel")).font(.subheadline.weight(.semibold))
                        Text(text)
                        Text(t("qa_sources")).font(.footnote.weight(.semibold))
                        ForEach(cites, id: \.id) { c in Text("\(key("qa_kinds_\(c.kind.rawValue)")): “\(c.text)”").font(.footnote).italic() }
                        Muted(t("qa_caution"))
                    }
                case .ok(.notFound)?, .notUnderstood?: Banner(text: t("qa_notFound"))
                case .unavailable?: Banner(text: t("ios_qa_unavailable"), tone: .warning)
                case .off?: TurnedOff()
                case nil: EmptyView()
                }
            }
        }
    }
}

// MARK: - Door Check

struct DoorCheckView: View {
    @Environment(PatientController.self) private var patient
    /// Opened from the Visit Loop's proactive alert: its drug is filled in and checked.
    var alert: DoorAlert?
    @State private var drug = ""
    @State private var newLine = true
    @State private var result: DoorCheckSummary?
    @State private var unknown = false
    @State private var added = false
    @State private var seeded = false
    private let classes = ["ADC_TOPO1", "ADC_OTHER", "PD1_PDL1_INHIBITOR", "CDK46_INHIBITOR", "PLATINUM", "TAXANE", "ANTI_HER2_ANTIBODY", "EGFR_TKI", "PARP_INHIBITOR", "INVESTIGATIONAL"]
    private func check(_ q: DoorCheckQuery) { added = false; result = patient.doorCheck(q, newLine: newLine); unknown = result == nil }
    var body: some View {
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section {
                Header(eyebrow: t("door_eyebrow"), title: t("door_title"), lede: t("door_lede"))
                NavigationLink(t("crossroads_nav")) { CrossroadsView() }.tapTarget()
            }
            if patient.insights == nil {
                Section { Text(t("empty_doorTitle")).font(.headline); Muted(t("empty_doorBody")) }
            } else {
                Section {
                    TextField(t("door_drug"), text: $drug)
                    Muted(t("door_drugHint"))
                    Toggle(t("door_newLine"), isOn: $newLine)
                    Button(t("door_check")) { check(.drug(drug)) }.disabled(drug.trimmingCharacters(in: .whitespaces).isEmpty).tapTarget()
                    if unknown { Banner(text: t("door_unknownDrug"), tone: .warning) }
                }
                Section(t("door_orClass")) { ForEach(classes, id: \.self) { c in Button(key("values_\(c)", c)) { check(.therapyClass(c)) }.tapTarget() } }
                if let r = result {
                    Section(t("door_resultTitle", ["drug": key("values_\(r.label)", r.label)])) {
                        Text(r.closes.isEmpty ? t("door_closesNone") : t("door_closes", ["count": r.closes.count, "total": r.before])).font(.headline)
                        ForEach(r.closes, id: \.nctId) { i in DoorItem(item: i) }
                        Text(r.opens.isEmpty ? t("door_opensNone") : t(r.opens.count == 1 ? "door_opensOne" : "door_opensOther", ["count": r.opens.count])).font(.headline)
                        ForEach(r.opens, id: \.nctId) { i in DoorItem(item: i) }
                        if r.shifts > 0 { Muted(t(r.shifts == 1 ? "door_shiftsOne" : "door_shiftsOther", ["count": r.shifts])) }
                        Banner(text: t("door_talk"))
                        Button(t("door_addToBrief")) { patient.rememberDoorCheck(r); added = true }.tapTarget()
                        if added { Banner(text: t("door_added"), tone: .success) }
                        if let seed = therapySeed(therapyClass: r.therapyClass, label: r.label) {
                            NavigationLink(t("crossroads_fromDoor")) { CrossroadsView(seed: seed) }.tapTarget()
                            Muted(t("crossroads_fromDoorHint"))
                        }
                    }
                }
            }
            Section { Muted(t("common_notAdvice")) }
        }
        .onAppear {
            guard let alert, !seeded, patient.insights != nil else { return }
            seeded = true
            drug = alert.drug
            result = patient.doorCheck(alert: alert, newLine: newLine)
            unknown = result == nil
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
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Brief

struct BriefView: View {
    @Environment(PatientController.self) private var patient
    @State private var message: (String, Tone)?
    @State private var checked = false
    @State private var pdf: SharedFile?
    @State private var pdfFailed = false
    private func link(_ s: SharedBrief) -> String { "https://inclusion-2fd28-app.web.app/b/\(s.id)#\(s.key)" }
    var body: some View {
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section { Header(eyebrow: t("brief_eyebrow"), title: t("brief_title"), lede: t("brief_lede")) }
            if let doc = patient.briefDocument() {
                Section(t("brief_questions")) {
                    Muted(t("brief_questionsLede"))
                    if doc.questions.isEmpty { Muted(t("brief_noQuestions")) }
                    ForEach(doc.questions, id: \.fact) { q in
                        VStack(alignment: .leading) {
                            Text(q.conflict ? t("ios_contradiction_question", ["fact": factLabel(q.fact)]) : t("brief_question", ["fact": factLabel(q.fact)]))
                            if q.settles > 0 { Muted(t(q.settles == 1 ? "brief_questionSettlesOne" : "brief_questionSettlesOther", ["count": q.settles])) }
                            else if let n = q.openIn { Muted(t(n == 1 ? "brief_questionOpenInOne" : "brief_questionOpenInOther", ["count": n])) }
                        }
                        .accessibilityElement(children: .combine)
                    }
                    // CARE-01: the one-page brief as a PDF, made here and shared from the share sheet.
                    Button { makePdf(doc) } label: { Label(t("ios_pdf_share"), systemImage: "square.and.arrow.up") }.buttonStyle(.borderedProminent).tapTarget()
                    if pdfFailed { Banner(text: t("ios_pdf_failed"), tone: .error) }
                }
                if let story = doc.symptomStory { Section(t("pulse_story_briefTitle")) { StoryLinesView(story: story) } }
                Section(t("brief_share")) {
                    if !patient.settings.featureShareLink { TurnedOff() } else {
                        Muted(t("brief_shareLede"))
                        Button(t("brief_shareButton")) {
                            Task {
                                do { let s = try await patient.shareBrief(); message = (t("brief_shareCreated", ["date": formatDate(s.expiresAt)]), .success) }
                                catch { message = (t("brief_shareFailed"), .error) }
                            }
                        }.tapTarget()
                        if let (m, tone) = message { Banner(text: m, tone: tone) }
                    }
                }
                if !patient.state.shares.isEmpty {
                    Section(t("brief_shares")) {
                        ForEach(patient.state.shares, id: \.id) { s in
                            VStack(alignment: .leading, spacing: 4) {
                                Muted(t("brief_shareLine", ["date": formatDate(s.createdAt), "expires": formatDate(s.expiresAt)]))
                                ShareLink(t("brief_linkLabel"), item: URL(string: link(s))!).tapTarget()
                            }
                        }
                        Button(t("brief_checkAnswers")) { Task { await patient.checkAnswers(); checked = true } }.tapTarget()
                        if checked && patient.answers.isEmpty { Muted(t("brief_answersNone")) }
                    }
                }
                if !patient.answers.isEmpty {
                    Section(t("brief_answersTitle")) {
                        Muted(t("brief_answersLede"))
                        ForEach(Array(patient.answers.enumerated()), id: \.offset) { _, set in
                            if let n = set.reply.note { Text("\(t("brief_clinicianNote")): \(n)").italic() }
                            ForEach(Array(set.reply.answers.enumerated()), id: \.offset) { _, a in
                                ButtonRow {
                                    Text(t("brief_answerLine", ["fact": factLabel(a.fact), "value": valueLabel(a.fact, a.value)]))
                                    let done = patient.state.facts[a.fact].map { $0.method == .CARE_TEAM && $0.value == a.value } ?? false
                                    if done { Label(t("brief_approved"), systemImage: "checkmark") } else { Button(t("brief_approve")) { patient.applyAnswer(set.share, a) }.tapTarget() }
                                }
                            }
                            Button(t("brief_rescreen")) { patient.markReviewed(set.share); patient.runScreening() }.tapTarget()
                        }
                    }
                }
            } else {
                Section { Text(t("empty_briefTitle")).font(.headline); Muted(t("empty_briefBody")) }
            }
        }
        .sheet(item: $pdf, onDismiss: { BriefPDF.discard() }) { f in ActivityView(items: [f.url]) }
    }

    private func makePdf(_ doc: BriefDocument) {
        pdfFailed = false
        if let url = BriefPDF.write(doc, demo: patient.isDemo) { pdf = SharedFile(url: url) } else { pdfFailed = true }
    }
}
