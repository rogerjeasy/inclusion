// Results Before the Call (RBC): new lab values and reports, read on this device, with calm mode,
// trends against the lab's range, verbatim report sentences with glossary terms, the public test
// explainer (its badge says which ran), questions for the care team, and the trial doors the new
// values moved. A photo of a paper report is read as text: Apple Vision recognizes the words on the
// device (Apple’s on-device model takes no images) and the text pipeline reads them.
import AuthenticationServices
import Charts
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

private func num(_ x: Double) -> String { x.formatted(.number.precision(.fractionLength(0...4))) }
private func shortDate(_ iso: String) -> String {
    let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.timeZone = TimeZone(identifier: "UTC")
    guard let d = f.date(from: String(iso.prefix(10))) else { return iso }
    var style = Date.FormatStyle.dateTime.day().month(.abbreviated)
    style.timeZone = TimeZone(identifier: "UTC") ?? .current
    return d.formatted(style)
}
private func plural(_ base: String, _ n: Int) -> String { "\(base)\(n == 1 ? "One" : "Other")" }
private func testName(_ code: String) -> String { key("resultsTests_\(code)_name", publicTest(code)?.abbr ?? code) }

struct NewResultsView: View {
    @Environment(PatientController.self) private var patient
    @State private var busy = false
    @State private var outcome: ResultsCheck?
    @State private var pickerOpen = false
    @State private var editingCalm = false
    @State private var photo = SnapState()
    @Environment(\.webAuthenticationSession) private var webAuth

    var body: some View {
        let r = patient.results
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("inbox_eyebrow"), title: t("inbox_title"), lede: t("inbox_lede"))
                calmCard(r)
                Card(title: t("inbox_sources_title")) {
                    Muted(t(patient.isDemo ? "inbox_sources_demo" : "inbox_sources_body"))
                    ButtonRow {
                        Button {
                            Task { busy = true; outcome = await patient.checkResults(); busy = false }
                        } label: { Label(t(patient.isDemo ? "inbox_checkDemo" : "inbox_check"), systemImage: "arrow.clockwise") }
                            .buttonStyle(.borderedProminent).tapTarget().disabled(busy)
                        Button { pickerOpen = true } label: { Label(t("inbox_sources_file"), systemImage: "doc") }
                            .buttonStyle(.bordered).tapTarget().disabled(patient.isDemo || busy)
                    }
                    if patient.resultsPortalAvailable {
                        if patient.resultsPortalConnected && outcome != .reconnect { Muted(t("inbox_sources_connected")) } else {
                            Button { Task { await connectPortal() } } label: { Label(t("inbox_sources_connect"), systemImage: "link") }
                                .buttonStyle(.bordered).tapTarget().disabled(busy)
                        }
                    }
                    if busy { ProgressView() }
                    if let outcome { Banner(text: message(outcome), tone: isError(outcome) ? .error : .info) }
                }
                Card(title: t("iosPhoto_resultsTitle")) {
                    Muted(t("iosPhoto_resultsBody"))
                    PhotoCapture(isDemo: patient.isDemo, busy: photo.busy, page: photo.page) { input in
                        photo = SnapState(busy: true); outcome = nil
                        Task {
                            switch await patient.readResultsPhoto(input, name: t("iosPhoto_resultsTitle")) {
                            case .success(let out): photo = SnapState(page: out.page); outcome = out.result
                            case .failure(let e): photo = SnapState(error: e)
                            }
                        }
                    }
                    if let e = photo.error { Banner(text: photoMessage(e), tone: .error) }
                }
                if patient.resultsHeld > 0 {
                    Card(title: t("inbox_held_title")) {
                        if patient.resultsReminderDue { Text(t("inbox_held_reminder")) }
                        Muted(t(plural("inbox_held_body", patient.resultsHeld), ["count": patient.resultsHeld]))
                        ButtonRow {
                            Button(t("inbox_held_called")) { patient.resultsTeamCalled() }.buttonStyle(.borderedProminent).tapTarget()
                            Button(t("inbox_held_later")) { patient.resultsRemindLater() }.buttonStyle(.bordered).tapTarget()
                        }
                    }
                }
                let shown = r.deliveries.filter { $0.status != .HELD }
                if shown.isEmpty && patient.resultsHeld == 0 {
                    Card(title: t("inbox_empty_title")) { Muted(t("inbox_empty_body")) }
                }
                ForEach(shown, id: \.id) { d in DeliveryCard(delivery: d, history: r.labs) }
            }.padding()
        }
        .navigationTitle(t("inbox_nav"))
        .task { await patient.markHeldReminderGiven() }
        // Leaving the inbox: what it showed as new is now opened (the unread count goes to zero).
        .onDisappear { patient.resultsMarkAllSeen() }
        .fileImporter(isPresented: $pickerOpen, allowedContentTypes: [.json, .plainText, .data]) { res in
            guard case .success(let url) = res else { return }
            Task {
                let ok = url.startAccessingSecurityScopedResource()
                defer { if ok { url.stopAccessingSecurityScopedResource() } }
                busy = true
                outcome = await patient.importResultsFile((try? String(contentsOf: url, encoding: .utf8)) ?? "", name: url.lastPathComponent)
                busy = false
            }
        }
    }

    @ViewBuilder private func calmCard(_ r: ResultsVault) -> some View {
        if let calm = r.calm, !editingCalm {
            HStack {
                Text(t("inbox_calm_current", ["choice": t(calm == .AFTER_CALL ? "inbox_calm_afterCall" : "inbox_calm_explain")]))
                Button(t("inbox_calm_change")) { editingCalm = true }.tapTarget()
            }
        } else {
            Card(title: t("inbox_calm_title")) {
                Muted(t("inbox_calm_body"))
                choice(.AFTER_CALL, "inbox_calm_afterCall", t("inbox_calm_afterCallHint", ["days": HOLD_REMINDER_DAYS]), r.calm)
                choice(.EXPLAIN, "inbox_calm_explain", t("inbox_calm_explainHint"), r.calm)
            }
        }
    }

    private func choice(_ mode: CalmMode, _ title: String, _ hint: String, _ current: CalmMode?) -> some View {
        Button { patient.setCalmMode(mode); editingCalm = false } label: {
            HStack(alignment: .top) {
                Image(systemName: current == mode ? "checkmark.circle.fill" : "circle")
                VStack(alignment: .leading) { Text(t(title)).bold(); Text(hint).font(.footnote).foregroundStyle(.secondary) }
            }.frame(maxWidth: .infinity, alignment: .leading).multilineTextAlignment(.leading)
        }
        .buttonStyle(.bordered).tapTarget()
        .accessibilityAddTraits(current == mode ? .isSelected : [])
    }

    private func isError(_ o: ResultsCheck) -> Bool {
        switch o { case .new, .nothingNew: false; default: true }
    }

    private func message(_ o: ResultsCheck) -> String {
        switch o {
        case .new: t("inbox_outcome_new")
        case .nothingNew(let b): b > 0 ? t(plural("inbox_outcome_backfill", b), ["count": b]) : t("inbox_outcome_nothingNew")
        case .noSource: t("inbox_outcome_noSource")
        case .demoOnly: t("inbox_outcome_demoOnly")
        case .notFhir: t("inbox_outcome_notFhir")
        case .failed, .dropped: t("inbox_outcome_failed")
        case .reconnect: t("inbox_outcome_reconnect")
        }
    }

    /// "Check the portal": the portal's sign-in with offline_access, then its new results.
    private func connectPortal() async {
        busy = true
        defer { busy = false }
        guard let url = await patient.connectResultsPortal() else { outcome = .failed; return }
        let redirect = try? await PortalSignIn.run(webAuth, url)
        outcome = await patient.completeResultsPortal(redirect)
    }
}

private struct DeliveryCard: View {
    @Environment(PatientController.self) private var patient
    let delivery: Delivery
    let history: [LabValue]

    var body: some View {
        let d = delivery
        Card(title: t("inbox_delivery_from", ["source": d.label, "date": shortDate(d.at)])) {
            Text(t(d.status == .ADDED ? "inbox_delivery_statusAdded" : d.status == .SEEN ? "inbox_delivery_statusSeen" : "inbox_delivery_statusNew"))
                .font(.caption.weight(.semibold))
            if d.backfill > 0 { Muted(t(plural("inbox_delivery_backfill", d.backfill), ["count": d.backfill])) }
            if let n = d.dropped, n > 0 { Muted(t(plural("inbox_delivery_dropped", n), ["count": n])) }
            if !d.labs.isEmpty {
                Text(t("inbox_labs_title")).font(.subheadline.weight(.semibold))
                ForEach(d.labs, id: \.self) { l in LabRow(lab: l, history: history.filter { $0.date <= l.date }) }
            }
            if !d.reports.isEmpty {
                Text(t("inbox_reports_title")).font(.subheadline.weight(.semibold))
                ForEach(d.reports, id: \.report.title) { r in
                    ReportReadingView(report: r)
                    ExplainerButton(testId: r.report.code)
                }
            }
            Label(t("inbox_notMeaning"), systemImage: "info.circle").font(.footnote)
            let qs = patient.resultsQuestions(d)
            if !qs.isEmpty {
                // "Questions for Dr. Patel" when the next visit names who it is with.
                let heading = patient.resultsQuestionsHeading()
                Text(t(heading.key.replacingOccurrences(of: ".", with: "_"), heading.params)).font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Muted(t("inbox_questions_hint"))
                ForEach(Array(qs.enumerated()), id: \.element.id) { i, q in
                    Text("\(i + 1). \(t(q.key.replacingOccurrences(of: ".", with: "_"), q.params))")
                }
            }
            if d.status == .ADDED {
                DoorNews(delivery: d, history: history)
            } else if !d.candidates.isEmpty {
                Button(t("inbox_add")) {
                    // VoiceOver hears the opened and closed doors at once.
                    if let added = patient.addResultsToFacts(d.id) {
                        let lines = doorAnnouncements(added, history: history).map(doorLine)
                        if !lines.isEmpty { AccessibilityNotification.Announcement(lines.joined(separator: " ")).post() }
                    }
                }.buttonStyle(.borderedProminent).tapTarget()
                Muted(t("inbox_addHint"))
            }
        }
    }
}

private struct LabRow: View {
    let lab: LabValue
    let history: [LabValue]

    var body: some View {
        let trend = trendOf(history, lab.code)
        let flag = flagOf(lab)
        let out = flag == .low || flag == .high
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(testName(lab.code)).font(.headline)
                Spacer()
                Label(t("inbox_labs_flag_\(flag.rawValue)"), systemImage: out ? "exclamationmark.triangle" : "checkmark.circle")
                    .font(.caption.weight(.semibold))
            }
            Text("\(num(lab.value)) \(lab.unit)").font(.title3.weight(.semibold)) + Text(range.map { " · \($0)" } ?? "").font(.footnote)
            if let line = changeLine(trend) { Text(line).font(.callout) }
            if trend.points.count > 1 { TrendChart(trend: trend, name: testName(lab.code)) }
            ExplainerButton(testId: lab.code)
        }
        .padding(12)
        .background(.background, in: RoundedRectangle(cornerRadius: 12))
    }

    private var range: String? {
        switch (lab.low, lab.high) {
        case (let l?, let h?): t("inbox_labs_range", ["low": num(l), "high": num(h)])
        case (let l?, nil): t("inbox_labs_rangeLow", ["low": num(l)])
        case (nil, let h?): t("inbox_labs_rangeHigh", ["high": num(h)])
        default: nil
        }
    }

    private func changeLine(_ trend: Trend) -> String? {
        guard let c = trend.change else { return nil }
        let head = c.kind == .first ? t("inbox_labs_change_FIRST")
            : t("inbox_labs_change_\(c.kind.rawValue)", ["from": num(c.from ?? 0), "date": shortDate(c.fromDate ?? "")])
        switch c.range {
        case .backInRange: return head + " " + t("inbox_labs_change_back")
        case .outOfRange: return head + " " + t("inbox_labs_change_out")
        case .none: return head
        }
    }
}

/// The patient's own values over time against the lab's range (shaded); out-of-range points are
/// drawn as diamonds, so status is never colour alone. VoiceOver reads the values.
private struct TrendChart: View {
    let trend: Trend
    let name: String

    var body: some View {
        Chart {
            if let low = trend.range?.low ?? trend.points.map(\.value).min(), let high = trend.range?.high ?? trend.points.map(\.value).max(),
               trend.range != nil {
                RectangleMark(yStart: .value("low", low), yEnd: .value("high", high)).foregroundStyle(Brand.primary.opacity(0.12))
            }
            ForEach(trend.points, id: \.date) { p in
                LineMark(x: .value(t("inbox_labs_date"), shortDate(p.date)), y: .value(t("inbox_labs_value"), p.value))
                PointMark(x: .value(t("inbox_labs_date"), shortDate(p.date)), y: .value(t("inbox_labs_value"), p.value))
                    .symbol(p.flag == .low || p.flag == .high ? .diamond : .circle)
            }
        }
        .frame(minHeight: 120)
        .accessibilityLabel(t("inbox_labs_trendLabel", ["test": name]))
        .accessibilityValue(trend.points.map { "\(shortDate($0.date)): \(num($0.value)) \(trend.unit), \(t("inbox_labs_flag_\($0.flag.rawValue)"))" }.joined(separator: "; "))
    }
}

private struct ReportReadingView: View {
    let report: ReadReport

    var body: some View {
        let r = report.reading
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(report.report.title).font(.headline)
                Spacer()
                Label(t("inbox_reports_badge"), systemImage: "iphone").font(.caption.weight(.semibold))
            }
            Muted(shortDate(report.report.date))
            if r.method == .none {
                Muted(t("inbox_reports_noReading"))
            } else {
                if !r.changes.isEmpty {
                    Text(t("inbox_reports_changedTitle")).font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    ForEach(r.changes, id: \.self) { s in
                        ReportText(text: s).padding(6).background(Brand.warn, in: RoundedRectangle(cornerRadius: 6))
                    }
                    Muted(t("inbox_reports_changedHint"))
                }
                let others = r.impression.filter { !r.changes.contains($0) }
                if !others.isEmpty {
                    Text(t("inbox_reports_impression")).font(.subheadline.weight(.semibold))
                    ForEach(others, id: \.self) { ReportText(text: $0) }
                }
                if !r.comparison.isEmpty {
                    Text(t("inbox_reports_comparison")).font(.subheadline.weight(.semibold))
                    ForEach(r.comparison, id: \.self) { ReportText(text: $0) }
                }
                if r.dropped > 0 { Muted(t(plural("inbox_reports_dropped", r.dropped), ["count": r.dropped])) }
            }
            DisclosureGroup(t("inbox_reports_fullReport")) { ReportText(text: report.report.text).font(.footnote) }
        }
    }
}

private struct TermID: Identifiable { let id: String }

/// A report sentence with its glossary terms (trial glossary and report words) tappable.
private struct ReportText: View {
    @Environment(PatientController.self) private var patient
    let text: String
    @State private var open: TermID?

    var body: some View {
        Text(attributed)
            .environment(\.openURL, OpenURLAction { url in
                guard url.scheme == "inclusion-term", let term = url.host() else { return .systemAction }
                open = TermID(id: term)
                return .handled
            })
            .alert(item: $open) { term in
                let (prefix, id) = (term.id.prefix(2), String(term.id.dropFirst(2)))
                let base = prefix == "r-" ? "resultsGlossary_terms_\(id)" : "glossary_terms_\(id)"
                return Alert(title: Text(key("\(base)_name", id)), message: Text(key("\(base)_body", "")), dismissButton: .default(Text(t("common_close"))))
            }
    }

    private var attributed: AttributedString {
        var out = AttributedString()
        for s in patient.reportGlossary.segments(text) {
            var part = AttributedString(s.text)
            let id: String? = switch s.term { case .glossary(let g)?: "g-\(g)"; case .report(let r)?: "r-\(r)"; case nil: nil }
            if let id, let url = URL(string: "inclusion-term://\(id)") {
                part.link = url
                part.underlineStyle = .single
            }
            out += part
        }
        return out
    }
}

/// "What is a CEA test?": only the test's public name is asked; the badge says which mode answered.
private struct ExplainerButton: View {
    @Environment(PatientController.self) private var patient
    let testId: String
    @State private var busy = false
    @State private var answer: ExplainOutcome?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                Task {
                    busy = true
                    answer = await patient.explainTest(testId, language: Locale.current.language.languageCode?.identifier ?? "en")
                    busy = false
                }
            } label: { Label(t("inbox_explain_ask", ["test": publicTest(testId)?.abbr ?? testId]), systemImage: "questionmark.bubble") }
                .tapTarget().disabled(busy)
            if busy { Muted(t("inbox_explain_loading")) }
            if let answer {
                let (badge, icon, text): (String, String, String) = switch answer {
                case .model(let text, .IN_CLOUD): (t("inbox_explain_cloud"), "cloud", text)
                case .model(let text, _): (t("inbox_explain_device"), "iphone", text)
                case .glossary: (t("inbox_explain_glossary"), "book", key("resultsTests_\(testId)_body", ""))
                }
                VStack(alignment: .leading, spacing: 4) {
                    Label(badge, systemImage: icon).font(.caption.weight(.semibold))
                    Text(text)
                    Muted(t("inbox_explain_disclaimer") + " " + t("inbox_explain_hint"))
                }
                .padding(10)
                .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// "Your ANC is back to 1.8. 2 trials' blood-count rules now pass."
private func doorLine(_ a: DoorAnnouncement) -> String {
    let group = t("inbox_doors_groups_\(a.category.rawValue)")
    let test = publicTest(a.lab.code)?.abbr ?? a.lab.code
    let lead = t(a.back ? "inbox_doors_leadBack" : "inbox_doors_leadNow", ["test": test, "value": num(a.lab.value)])
    let pass = a.nowPass.isEmpty ? "" : " " + t(plural("inbox_doors_pass", a.nowPass.count), ["count": a.nowPass.count, "group": group])
    let fail = a.nowFail.isEmpty ? "" : " " + t(plural("inbox_doors_fail", a.nowFail.count), ["count": a.nowFail.count, "group": group])
    return lead + pass + fail
}

/// The door announcements with links to the trials.
private struct DoorNews: View {
    @Environment(PatientController.self) private var patient
    let delivery: Delivery
    let history: [LabValue]

    var body: some View {
        if let doors = delivery.doors {
            let lines = doorAnnouncements(delivery, history: history)
            VStack(alignment: .leading, spacing: 8) {
                if lines.isEmpty && doors.opened.isEmpty && doors.closed.isEmpty { Text(t("inbox_addedNone")) }
                ForEach(lines, id: \.category) { a in
                    Label(doorLine(a), systemImage: "door.left.hand.open").font(.callout.weight(.semibold))
                    ForEach(a.nowPass + a.nowFail, id: \.self) { id in NavigationLink(id) { TrialView(id: id) } }
                }
                if !doors.opened.isEmpty {
                    Text(t("inbox_doors_openedTitle")).font(.subheadline.weight(.semibold))
                    ForEach(doors.opened, id: \.nctId) { d in NavigationLink(patient.programsById[d.nctId]?.title ?? d.nctId) { TrialView(id: d.nctId) } }
                }
                if !doors.closed.isEmpty {
                    Text(t("inbox_doors_closedTitle")).font(.subheadline.weight(.semibold))
                    ForEach(doors.closed, id: \.nctId) { d in NavigationLink(patient.programsById[d.nctId]?.title ?? d.nctId) { TrialView(id: d.nctId) } }
                }
                NavigationLink(t("inbox_doors_viewTrials")) { ResultsView() }.buttonStyle(.bordered).tapTarget()
            }
            .padding(12)
            .background(Brand.info, in: RoundedRectangle(cornerRadius: 12))
        } else {
            Muted(t("inbox_addedNoTrials"))
        }
    }
}
