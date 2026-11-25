// Visit Loop (mirror apps/web/src/ui/pages/VisitsPage.tsx): the ranked agenda (print/share sheet,
// encrypted Round-Trip link), the proactive Door Check alert, the After-Visit Summary read on the
// device and confirmed item by item, and the visits with their morning-of local reminder.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

/// An item's text params as the reader sees them (fact names and dates formatted).
private func shownStrings(_ c: AgendaContribution) -> [String: String] {
    var p: [String: String] = [:]
    for (k, v) in c.params { if case .string(let s) = v { p[k] = k == "fact" ? factLabel(s) : k == "date" ? formatDate(s) : s } }
    return p
}

/// An agenda item's text, filled following the web's params convention (fact, date, numbers).
func agendaText(_ c: AgendaContribution) -> String? {
    var p: [String: Any] = shownStrings(c)
    for (k, v) in c.params { if case .number(let n) = v { p[k] = formatNumber(n) } }
    let base = c.messageKey.replacingOccurrences(of: ".", with: "_")
    let n = (c.params["settles"] ?? c.params["count"])?.finiteNumber
    let name = n == 1 && key("\(base)One", "") != "" ? "\(base)One" : base
    let template = key(name, "")
    guard !template.isEmpty else { return nil }
    return p.reduce(template) { $0.replacingOccurrences(of: "{\($1.key)}", with: "\($1.value)") }
}

/// An item as one line for the on-device polisher: its text, and the shown values (fact names, trial
/// IDs, medicines, dates) a rewrite must keep word for word. Numbers are checked separately.
func agendaLine(_ c: AgendaContribution) -> AgendaLine? {
    guard let text = agendaText(c) else { return nil }
    let keep = shownStrings(c).values.filter { !$0.isEmpty && text.contains($0) }.sorted()
    return AgendaLine(id: c.id, text: text, keep: keep)
}

struct AgendaListView: View {
    let items: [AgendaContribution]
    /// The on-device rewrites by item ID (Visit Loop's optional polishing); others keep their wording.
    var polished: [String: String]? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(items.enumerated()), id: \.element.id) { i, c in
                if let text = polished?[c.id] ?? agendaText(c) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("\(i + 1).").bold()
                        VStack(alignment: .leading, spacing: 2) {
                            Label(key("visitLoop_urgency_\(c.urgency)", ""), systemImage: c.urgency >= 2 ? "exclamationmark.triangle.fill" : c.urgency == 1 ? "questionmark.circle" : "info.circle")
                                .font(.caption.weight(.semibold))
                            Text(text)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}

struct VisitsView: View {
    @Environment(PatientController.self) private var patient
    @State private var shareMessage: (String, Tone)?
    @State private var notes = ""
    @State private var reading: SummaryReading?
    @State private var readError: SummaryError?
    @State private var saved: SaveOutcome?
    @State private var busy = false
    @State private var editing: Visit?
    @State private var photo = SnapState()
    // Optional polishing of the wording, on this device only; the ranking and the link are unchanged.
    @State private var polish: (agenda: [AgendaContribution], lines: [String: String])?
    @State private var polishNote: String?
    @State private var showOriginal = false
    @State private var polishing = false

    private var loop: VisitLoopController { VisitLoopController(patient: patient) }

    /// The headline, with the nearest closing trial's distance when one is known.
    private func alertHeadline(_ a: DoorAlert) -> String {
        let one = a.closes.count == 1
        var p: [String: Any] = ["drug": a.drug, "count": formatNumber(Double(a.closes.count))]
        guard let km = nearestClosingKm(a) else { return t(one ? "visitLoop_alertBodyOne" : "visitLoop_alertBody", p) }
        p["km"] = formatNumber(km.rounded())
        return t(one ? "visitLoop_alertBodyOneNear" : "visitLoop_alertBodyNear", p)
    }

    var body: some View {
        let loop = self.loop
        let agenda = loop.agenda
        let next = loop.next
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section { Header(eyebrow: t("visitLoop_eyebrow"), title: t("visitLoop_title"), lede: t("visitLoop_lede")) }
            if next?.date == patient.today { Section { Card(title: t("visitLoop_todayTitle")) { Text(t("visitLoop_todayBody")) } } }
            ForEach(loop.alerts, id: \.therapyClass) { a in
                Section(t("visitLoop_alertTitle")) {
                    Banner(text: alertHeadline(a), tone: .error)
                    ForEach(a.closes, id: \.nctId) { c in
                        NavigationLink { TrialView(id: c.nctId) } label: {
                            Text(c.title + " · " + c.nctId + (c.distanceKm.map { " · " + t("common_km", ["km": formatNumber($0.rounded())]) } ?? ""))
                        }
                    }
                    Text(t("visitLoop_alertAsk"))
                    DrugExplainerView(drug: a.drug)
                    Muted(t("visitLoop_alertUntil", ["date": formatDate(a.expiresOn)]))
                    // As on the web and Android: Door Check, with the alert's drug already checked.
                    NavigationLink { DoorCheckView(alert: a) } label: { Label(t("visitLoop_openDoorCheck"), systemImage: "door.left.hand.open") }.tapTarget()
                    Button(t("visitLoop_dismiss")) { loop.dismissAlert(a.therapyClass) }.tapTarget()
                }
            }
            Section(t("visitLoop_agendaTitle")) {
                if let next { Muted(t("visitLoop_agendaFor", ["date": formatDate(next.date)])) }
                Muted(t("visitLoop_agendaLede"))
                // A new agenda (a save, a new symptom) means the old rewrites no longer match it.
                let hasPolish = polish?.agenda == agenda
                let polished = hasPolish && !showOriginal ? polish?.lines : nil
                if agenda.isEmpty { Muted(t("visitLoop_agendaEmpty")) } else { AgendaListView(items: agenda, polished: polished) }
                if polished != nil { Label(t("visitLoop_polished"), systemImage: "iphone").font(.caption) }
                Text(t("visitLoop_careTeamDecides")).font(.footnote)
                if !agenda.isEmpty {
                    if hasPolish {
                        Button(t(showOriginal ? "visitLoop_polishShow" : "visitLoop_polishOriginal")) { showOriginal.toggle() }.tapTarget()
                    } else {
                        Button {
                            polishing = true; polishNote = nil
                            Task {
                                let language = Locale.current.language.languageCode?.identifier ?? "en"
                                switch await loop.polishAgenda(agenda.compactMap(agendaLine), language: language) {
                                case .unavailable: polishNote = t("visitLoop_polishUnavailable")
                                case .polished(let lines) where lines.isEmpty: polishNote = t("visitLoop_polishNothing")
                                case .polished(let lines): polish = (agenda, lines); showOriginal = false
                                }
                                polishing = false
                            }
                        } label: { Label(t("visitLoop_polish"), systemImage: "iphone") }.disabled(polishing).tapTarget()
                    }
                    if let polishNote { Muted(polishNote) }
                    // Print or save as a file from the share sheet: plain text, made on the device.
                    ShareLink(item: agendaPlainText(agenda, next, polished)) { Label(t("visitLoop_print"), systemImage: "printer") }.tapTarget()
                    if patient.insights != nil && patient.settings.featureShareLink {
                        Button(t("visitLoop_share")) {
                            Task {
                                do {
                                    let s = try await loop.shareAgenda(next)
                                    shareMessage = (t("visitLoop_shared", ["date": formatDate(s.expiresAt)]) + " " + t("visitLoop_answersHint")
                                        + (hasPolish ? " " + t("visitLoop_polishShareNote") : ""), .success)
                                }
                                catch { shareMessage = (t("visitLoop_shareFailed"), .error) }
                            }
                        }.buttonStyle(.borderedProminent).tapTarget()
                    }
                    if let (m, tone) = shareMessage { Banner(text: m, tone: tone) }
                }
            }
            Section(t("visitLoop_afterTitle")) { afterVisit(loop) }
            Section(t("visitLoop_upcomingTitle")) {
                if loop.upcoming.isEmpty { Muted(t("visitLoop_noVisits")) }
                ForEach(loop.upcoming) { v in
                    if editing?.id == v.id { VisitFormView(initial: v) { editing = nil } } else {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(v.time.map { t("visitLoop_visitAt", ["date": formatDate(v.date), "time": $0]) } ?? formatDate(v.date)).font(.headline)
                            if v.date == patient.today { Label(t("visitLoop_today"), systemImage: "calendar").font(.caption) }
                            let who = [v.clinician, v.place].filter { !$0.isEmpty }.joined(separator: " · ")
                            if !who.isEmpty { Muted(who) }
                            ButtonRow {
                                Button(t("visitLoop_edit")) { editing = v }.tapTarget()
                                Button(t("visitLoop_delete"), role: .destructive) { Task { await loop.deleteVisit(v.id) } }.tapTarget()
                            }
                        }
                    }
                }
                if patient.isDemo && loop.upcoming.isEmpty && loop.sample != nil {
                    Button(t("visitLoop_addSample")) { Task { await loop.addSampleVisit() } }.tapTarget()
                }
                Text(t("visitLoop_addTitle")).font(.headline)
                VisitFormView(initial: nil) {}
                Muted(t("visitLoop_reminderNote"))
            }
        }
        .navigationTitle(t("visitLoop_nav"))
        .task { loop.takeDueReminders() }
    }

    private func agendaPlainText(_ items: [AgendaContribution], _ next: Visit?, _ polished: [String: String]? = nil) -> String {
        var lines = [t("visitLoop_agendaTitle")]
        if let next { lines.append(t("visitLoop_agendaFor", ["date": formatDate(next.date)])) }
        for (i, c) in items.enumerated() { if let s = polished?[c.id] ?? agendaText(c) { lines.append("\(i + 1). \(key("visitLoop_urgency_\(c.urgency)", "")): \(s)") } }
        lines.append(t("visitLoop_careTeamDecides"))
        return lines.joined(separator: "\n")
    }

    @ViewBuilder private func afterVisit(_ loop: VisitLoopController) -> some View {
        Muted(t("visitLoop_afterLede"))
        if let s = saved {
            Banner(text: t("visitLoop_saved", ["rescreened": formatNumber(Double(s.rescreened)), "possible": formatNumber(Double(s.nowPossible))])
                + (s.medications > 0 ? " " + t("visitLoop_medsSaved", ["count": formatNumber(Double(s.medications))]) : ""), tone: .success)
        }
        let visitId = loop.loop.visits.last { $0.date <= patient.today }?.id
        if let r = reading {
            SummaryReview(reading: r, onSave: { choice in
                Task { saved = await loop.save(r, choice, label: t("visitLoop_summaryTitle")); reading = nil; notes = "" }
            }, onDiscard: { reading = nil })
        } else if patient.isDemo {
            if let sample = loop.sample {
                Muted(t("visitLoop_sampleNote"))
                Text(sample).font(.footnote.monospaced())
                Button(t("visitLoop_useSample")) { read(loop, sample, visitId) }.buttonStyle(.borderedProminent).disabled(busy).tapTarget()
            }
        } else {
            TextField(t("visitLoop_notes"), text: $notes, prompt: Text(t("visitLoop_notesHint")), axis: .vertical).lineLimit(4...12)
            Button(t("visitLoop_read")) { read(loop, notes, visitId) }.buttonStyle(.borderedProminent).disabled(busy).tapTarget()
        }
        if reading == nil {
            // A photo of the summary: its words are recognized on this device, then read like the text.
            Text(t("iosPhoto_visitTitle")).font(.headline)
            Muted(t("iosPhoto_visitBody"))
            PhotoCapture(isDemo: patient.isDemo, busy: photo.busy, page: photo.page) { input in
                photo = SnapState(busy: true); saved = nil; readError = nil
                Task {
                    switch await loop.readPhoto(input, title: t("visitLoop_summaryTitle"), visitId: visitId) {
                    case .success(let out): photo = SnapState(page: out.page); reading = out.result
                    case .failure(let e): photo = SnapState(error: e)
                    }
                }
            }
            if let e = photo.error { Banner(text: photoMessage(e), tone: .error) }
        }
        if let e = readError { Banner(text: key("visitLoop_readErrors_\(e.rawValue)", ""), tone: .error) }
    }

    private func read(_ loop: VisitLoopController, _ text: String, _ visitId: String?) {
        busy = true; saved = nil; readError = nil
        Task {
            switch await loop.readText(String(text.prefix(MAX_AVS_CHARS)), title: t("visitLoop_summaryTitle"), visitId: visitId) {
            case .success(let r): reading = r
            case .failure(let e): readError = e
            }
            busy = false
        }
    }
}

private struct SummaryReview: View {
    let reading: SummaryReading
    let onSave: (SummaryChoice) -> Void
    let onDiscard: () -> Void
    @State private var answers = Set<Int>()
    @State private var meds = Set<Int>()
    @State private var procs = Set<Int>()
    @State private var next = false
    @State private var empty = false

    private func item(_ on: Bool, _ title: String, _ quote: String, _ checked: Bool, _ notes: [String], _ toggle: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.headline)
            Text("“\(quote)”").italic()
            Label(t(checked ? "visitLoop_quoteChecked" : "visitLoop_quoteUnchecked"), systemImage: checked ? "checkmark.seal" : "exclamationmark.triangle").font(.caption)
            ForEach(notes, id: \.self) { Muted($0) }
            Toggle(t(on ? "visitLoop_confirmed" : "visitLoop_confirm"), isOn: Binding(get: { on }, set: { _ in toggle() })).tapTarget()
        }
    }

    var body: some View {
        let r = reading.reading
        let model = { (from: Bool) in from ? [t("visitLoop_fromModel")] : [] }
        Text(t("visitLoop_reviewTitle")).font(.headline).accessibilityAddTraits(.isHeader)
        Muted(t("visitLoop_reviewLede"))
        if !r.answers.isEmpty { Text(t("visitLoop_groupAnswers")).font(.subheadline.weight(.semibold)) }
        ForEach(Array(r.answers.enumerated()), id: \.offset) { i, a in
            item(answers.contains(i), "\(factLabel(a.candidate.id)): \(valueLabel(a.candidate.id, a.candidate.value))", a.candidate.source.quote ?? "", a.checked,
                 (a.open ? [t("visitLoop_answersAgenda")] : []) + model(a.candidate.method == .DEVICE_MODEL)) { if answers.contains(i) { answers.remove(i) } else { answers.insert(i) } }
        }
        if !r.medications.isEmpty { Text(t("visitLoop_groupMeds")).font(.subheadline.weight(.semibold)) }
        ForEach(Array(r.medications.enumerated()), id: \.offset) { i, m in
            item(meds.contains(i), "\(m.drug) (\(key("values_\(m.therapyClass)", m.therapyClass))) · \(key("visitLoop_status_\(m.status.rawValue)", m.status.rawValue))", m.quote, m.checked, model(m.fromModel)) {
                if meds.contains(i) { meds.remove(i) } else { meds.insert(i) }
            }
            // The public "what is this drug" question, next to the private reading.
            DrugExplainerView(drug: m.drug)
        }
        if !r.procedures.isEmpty || r.nextVisit != nil { Text(t("visitLoop_groupPlans")).font(.subheadline.weight(.semibold)) }
        ForEach(Array(r.procedures.enumerated()), id: \.offset) { i, p in
            item(procs.contains(i), key("visitLoop_procedures_\(p.kind)", p.kind), p.quote, p.checked, model(p.fromModel)) { if procs.contains(i) { procs.remove(i) } else { procs.insert(i) } }
        }
        if let nv = r.nextVisit {
            item(next, t("visitLoop_nextVisitLine", ["date": formatDate(nv.date)]), nv.quote, nv.checked, [t("visitLoop_nextVisitAdds")] + model(nv.fromModel)) { next.toggle() }
        }
        if empty { Banner(text: t("visitLoop_nothingConfirmed"), tone: .error) }
        ButtonRow {
            Button(t("visitLoop_saveConfirmed")) {
                guard !(answers.isEmpty && meds.isEmpty && procs.isEmpty && !next) else { empty = true; return }
                onSave(SummaryChoice(
                    answers: answers.sorted().map { r.answers[$0].candidate },
                    medications: meds.sorted().map { r.medications[$0] }.filter { $0.status == .PLANNED || $0.status == .NEW }
                        .map { PlannedMedication(drug: $0.drug, therapyClass: $0.therapyClass, status: $0.status.rawValue, quote: $0.quote, startOn: $0.startOn) },
                    procedures: procs.sorted().map { [r.procedures[$0].kind, r.procedures[$0].quote] },
                    nextVisit: next ? r.nextVisit?.date : nil))
            }.buttonStyle(.borderedProminent).tapTarget()
            Button(t("visitLoop_discard"), action: onDiscard).tapTarget()
        }
    }
}

private struct VisitFormView: View {
    @Environment(PatientController.self) private var patient
    let initial: Visit?
    let onDone: () -> Void
    @State private var date = Date()
    @State private var hasTime = false
    @State private var time = Date()
    @State private var clinician = ""
    @State private var place = ""
    @State private var error: VisitError?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            DatePicker(t("visitLoop_date"), selection: $date, displayedComponents: .date)
            Toggle(t("visitLoop_time"), isOn: $hasTime)
            if hasTime { DatePicker(t("visitLoop_time"), selection: $time, displayedComponents: .hourAndMinute) }
            TextField(t("visitLoop_clinician"), text: $clinician, prompt: Text(t("visitLoop_clinicianHint")))
            TextField(t("visitLoop_place"), text: $place, prompt: Text(t("visitLoop_placeHint")))
            if let error { Banner(text: key("visitLoop_errors_\(error.rawValue)", ""), tone: .error) }
            ButtonRow {
                Button(t("visitLoop_save")) { save() }.buttonStyle(.bordered).tapTarget()
                if initial != nil { Button(t("visitLoop_cancel"), action: onDone).tapTarget() }
            }
        }
        .onAppear {
            guard let v = initial else { return }
            date = dayDate(v.date) ?? Date(); clinician = v.clinician; place = v.place
            if let tm = v.time, let h = Int(tm.prefix(2)), let m = Int(tm.suffix(2)) {
                hasTime = true; time = Calendar.current.date(bySettingHour: h, minute: m, second: 0, of: Date()) ?? Date()
            }
        }
    }

    private func save() {
        let c = Calendar.current.dateComponents([.hour, .minute], from: time)
        let input = VisitInput(date: isoDay(date), time: hasTime ? String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0) : nil, clinician: String(clinician.prefix(120)), place: String(place.prefix(120)))
        let loop = VisitLoopController(patient: patient)
        Task {
            if let initial { error = await loop.editVisit(initial.id, input) } else { error = await loop.addVisit(input) }
            if error == nil { if initial == nil { clinician = ""; place = ""; hasTime = false }; onDone() }
        }
    }
}

/// Home's card: shown only when a visit is planned or a door alert is running.
struct NextVisitCard: View {
    @Environment(PatientController.self) private var patient
    var body: some View {
        let loop = VisitLoopController(patient: patient)
        if loop.next != nil || !loop.alerts.isEmpty {
            Card(title: t("visitLoop_nextTitle")) {
                Text(loop.next.map { formatDate($0.date) } ?? t("visitLoop_nextNone"))
                let n = loop.agenda.count
                if n > 0 { Muted(t("visitLoop_nextQuestions", ["count": formatNumber(Double(n))])) }
                if !loop.alerts.isEmpty { Banner(text: t("visitLoop_alertTitle"), tone: .error) }
                NavigationLink(t("visitLoop_openVisits")) { VisitsView() }.buttonStyle(.bordered).tapTarget()
            }
        }
    }
}

/// "What is capecitabine?" (Visit Loop): public medicine, so the question may go to the cloud model
/// (prefers the cloud); only the drug's public name from the RxNorm table is ever asked. The badge says
/// which answered: the cloud, this device, or the built-in glossary for the drug's class.
struct DrugExplainerView: View {
    @Environment(PatientController.self) private var patient
    let drug: String
    @State private var busy = false
    @State private var answer: DrugExplainOutcome?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                Task {
                    busy = true
                    answer = await VisitLoopController(patient: patient).explainDrug(drug, language: Locale.current.language.languageCode?.identifier ?? "en")
                    busy = false
                }
            } label: { Label(t("visitLoop_drugAsk", ["drug": drug]), systemImage: "questionmark.bubble") }
                .tapTarget().disabled(busy)
            if busy { Muted(t("inbox_explain_loading")) }
            if let answer {
                let none = t("visitLoop_drugGlossaryNone")
                let (badge, icon, text): (String, String, String) = switch answer {
                case .model(let text, .IN_CLOUD): (t("inbox_explain_cloud"), "cloud", text)
                case .model(let text, _): (t("inbox_explain_device"), "iphone", text)
                case .glossary(let cls): (t("inbox_explain_glossary"), "book", cls.map { key("visitLoop_drugGlossary_\($0)", none) } ?? none)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(t("visitLoop_drugTitle", ["drug": drug])).font(.subheadline.weight(.semibold))
                    Label(badge, systemImage: icon).font(.caption.weight(.semibold))
                    Text(text)
                    Muted(t("visitLoop_drugDisclaimer") + " " + t("visitLoop_drugHint"))
                }
                .padding(10)
                .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
                .accessibilityElement(children: .combine)
            }
        }
    }
}
