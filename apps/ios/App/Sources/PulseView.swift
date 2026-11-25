// Daily Pulse (mirror apps/web/src/ui/pages/PulsePage.tsx): today's tap scale, temperature and own
// words (read on this device), the deterministic triage with the clinic's number first on RED,
// fact drift, two weeks of trends, the visit agenda, the weekly Symptom Story and the reminder.
import InclusionApplication
import InclusionDomain
import SwiftUI

private let trendDays = 14

private func levelLabel(_ attribute: String, _ v: Int) -> String { key("pulse_scale_\(attribute)\(v)", "\(v)") }

struct PulseView: View {
    @Environment(AppModel.self) private var app
    @Environment(PatientController.self) private var patient
    @State private var editing = false
    @State private var clinicOpen = false

    var body: some View {
        let pulse = app.pulse
        let s = pulse.state
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("pulse_eyebrow"), title: t("pulse_title"), lede: t("pulse_lede"))
                // The triage card carries this line itself once it shows.
                if pulse.result == nil || editing { Muted(t("pulse_notInstead")) }
                if let r = pulse.result, !editing {
                    TriageCard(result: r, clinic: s.clinic, program: pulse.program, activityDays: pulse.activityDays)
                    Button(t("pulse_form_edit")) { editing = true }.tapTarget()
                }
                if s.clinic == nil || clinicOpen { ClinicForm(initial: s.clinic) { clinicOpen = false } }
                if editing || pulse.todayCheckIn == nil {
                    CheckInForm(initial: pulse.todayCheckIn) { editing = false }
                }
                ForEach(pulse.drift, id: \.value) { p in
                    Card(title: t("pulse_drift_title")) {
                        Text(t("pulse_drift_body", ["days": p.days, "window": p.window]))
                        Text(t("pulse_drift_question", ["value": p.value])).bold()
                        Muted(t(p.value >= 3 ? "pulse_drift_ecog3" : "pulse_drift_ecog2"))
                        Muted(t("pulse_drift_careTeam"))
                        ButtonRow {
                            Button(t("pulse_drift_confirm")) { pulse.confirmDrift(p) }.buttonStyle(.borderedProminent).tapTarget()
                            Button(t("pulse_drift_dismiss")) { pulse.dismissDrift(p) }.tapTarget()
                        }
                    }
                }
                if !pulse.agenda.isEmpty {
                    Card(title: t("pulse_agenda_title")) {
                        Muted(t("pulse_agenda_lede"))
                        ForEach(pulse.agenda, id: \.id) { a in Text("• " + (agendaText(a) ?? a.messageKey)) }
                    }
                }
                Trends(checkins: s.checkins, today: pulse.today)
                StoryCard(story: pulse.story)
                if let c = s.clinic, !clinicOpen {
                    Card(title: t("pulse_clinic_title")) {
                        Text(t("pulse_clinic_current", ["name": c.name ?? t("pulse_result_clinicFallback"), "phone": c.afterHours]))
                        Button(t("pulse_clinic_edit")) { clinicOpen = true }.tapTarget()
                    }
                }
                ReminderCard(setting: s.reminder)
            }
            .padding()
        }
        .navigationTitle(t("pulse_nav"))
        .task {
            pulse.seedDemoIfNeeded()
            pulse.setBundled(await app.triageProgram())
        }
    }
}

private struct TriageCard: View {
    let result: TriageResult
    let clinic: ClinicContact?
    let program: TriageProgram
    /// Tiring days in a row when the visit agenda asks about daily activity.
    let activityDays: Int?
    @Environment(\.openURL) private var openURL

    var body: some View {
        let name = clinic?.name ?? t("pulse_result_clinicFallback")
        let phone = result.level == .RED ? clinic?.afterHours : (clinic?.daytime ?? clinic?.afterHours)
        let sources = Dictionary(program.sources.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        Card {
            if result.level != .GREEN {
                if let phone {
                    Button {
                        if let url = URL(string: "tel:" + phone.filter { $0.isNumber || $0 == "+" }) { openURL(url) }
                    } label: {
                        Label(t(result.level == .RED ? "pulse_result_callAfterHours" : "pulse_result_callDaytime", ["name": name, "phone": phone]), systemImage: "phone.fill")
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(result.level == .RED ? .red : Brand.primary)
                } else {
                    Muted(t("pulse_result_noClinic"))
                }
            }
            Label(t(result.level == .RED ? "pulse_result_redTitle" : result.level == .AMBER ? "pulse_result_amberTitle" : "pulse_result_greenTitle"),
                  systemImage: result.level == .GREEN ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                .font(.title3.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            if result.level == .GREEN { Text(t("pulse_result_greenBody")) }
            ForEach(result.fired, id: \.id) { f in
                VStack(alignment: .leading, spacing: 4) {
                    Text(key("pulse_rule_\(f.message)", f.message))
                    ForEach(f.cites, id: \.span) { c in Muted(t("pulse_result_source", ["publisher": sources[c.source]?.publisher ?? "", "span": c.span])) }
                }
            }
            if result.level == .RED { Muted(t("pulse_result_emergency")) }
            if !result.tips.isEmpty {
                Text(t("pulse_result_tipsTitle")).bold().accessibilityAddTraits(.isHeader)
                ForEach(result.tips, id: \.id) { tip in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(key("pulse_tip_\(tip.message)", tip.message))
                        ForEach(tip.cites, id: \.span) { c in Muted(t("pulse_result_source", ["publisher": sources[c.source]?.publisher ?? "", "span": c.span])) }
                    }
                }
            }
            if let days = activityDays { Muted(t("pulse_result_activity", ["days": days])) }
            Muted(t("pulse_notInstead"))
            Muted(t("pulse_result_rulesVersion", ["revision": result.revision]))
        }
        .accessibilityElement(children: .contain)
    }
}

private struct ScaleRow: View {
    let symptom: String, attribute: String
    @Binding var value: Int
    var body: some View {
        Picker(key("pulse_attributes_\(attribute)", attribute), selection: $value) {
            ForEach(0...4, id: \.self) { n in Text(levelLabel(attribute, n)).tag(n) }
        }
        .pickerStyle(.menu)
        .accessibilityLabel("\(key("pulse_symptoms_\(symptom)", symptom)): \(key("pulse_attributes_\(attribute)", attribute))")
        .tapTarget()
    }
}

private struct CheckInForm: View {
    @Environment(AppModel.self) private var app
    @Environment(PatientController.self) private var patient
    let initial: CheckIn?
    let onSaved: () -> Void
    @State private var ratings: [String: Int] = [:]
    @State private var fahrenheit = Locale.current.measurementSystem == .us
    @State private var temp = ""
    @State private var note = ""
    @State private var items: [PulseItem] = []
    @State private var reading: TextReading?
    @State private var nothing = false
    @State private var busy = false
    @State private var tempError = false
    @State private var pounds = Locale.current.measurementSystem == .us
    @State private var weight = ""
    @State private var weightError = false

    private func binding(_ s: String, _ a: String) -> Binding<Int> {
        Binding(get: { ratings["\(s):\(a)"] ?? 0 }, set: { ratings["\(s):\(a)"] = $0 })
    }

    var body: some View {
        Card(title: t("pulse_form_title")) {
            Muted(t("pulse_form_lede"))
            ForEach(pulseSymptoms, id: \.self) { s in
                let attrs = pulseSymptomAttributes[s] ?? []
                let open = attrs.contains { (ratings["\(s):\($0)"] ?? 0) > 0 }
                VStack(alignment: .leading, spacing: 4) {
                    Text(key("pulse_symptoms_\(s)", s)).bold()
                    ForEach(Array(attrs.enumerated()), id: \.offset) { i, a in
                        if i == 0 || open { ScaleRow(symptom: s, attribute: a, value: binding(s, a)) }
                    }
                }
            }
            Text(t("pulse_form_temperature")).bold()
            HStack {
                TextField(t("pulse_form_temperature"), text: $temp).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
                Picker(t("pulse_form_unit"), selection: $fahrenheit) {
                    Text(t("pulse_form_unitC")).tag(false)
                    Text(t("pulse_form_unitF")).tag(true)
                }.pickerStyle(.segmented).fixedSize()
            }
            Muted(t("pulse_form_temperatureHint"))
            if tempError { Banner(text: t("pulse_form_temperatureInvalid"), tone: .error) }
            Text(t("pulse_form_weight")).bold()
            HStack {
                TextField(t("pulse_form_weight"), text: $weight).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
                Picker(t("pulse_form_unit"), selection: $pounds) {
                    Text(t("pulse_form_unitKg")).tag(false)
                    Text(t("pulse_form_unitLb")).tag(true)
                }.pickerStyle(.segmented).fixedSize()
            }
            Muted(t("pulse_form_weightHint"))
            if weightError { Banner(text: t("pulse_form_weightInvalid"), tone: .error) }
            Text(t("pulse_form_ownWords")).bold()
            TextField(t("pulse_form_ownWords"), text: $note, axis: .vertical).lineLimit(2...5).textFieldStyle(.roundedBorder)
                .onChange(of: note) { _, v in if v.count > maxPulseText { note = String(v.prefix(maxPulseText)) } }
            Muted(t("pulse_form_ownWordsHint"))
            if patient.modelAvailability != .available { Muted(t("pulse_form_noModel")) }
            ButtonRow {
                Button(t("pulse_form_read")) {
                    busy = true; nothing = false
                    Task { reading = await app.pulse.readText(note); nothing = reading == nil; busy = false }
                }.buttonStyle(.bordered).disabled(note.trimmingCharacters(in: .whitespaces).isEmpty || busy).tapTarget()
                if patient.isDemo { Button(t("pulse_form_demoWords")) { note = rosaDemoText }.tapTarget() }
            }
            if nothing { Banner(text: t("pulse_reading_nothing")) }
            if let r = reading { ReadingBox(reading: r, onUse: use) { reading = nil } }
            Button {
                save()
            } label: { Text(t("pulse_form_save")).frame(maxWidth: .infinity, minHeight: 44) }
                .buttonStyle(.borderedProminent)
        }
        .onAppear {
            guard let c = initial else { return }
            for (s, r) in c.ratings { for (a, n) in r { ratings["\(s):\(a)"] = n } }
            if let tc = c.temperatureC { temp = formatNumber(fahrenheit ? celsiusToFahrenheit(tc) : tc) }
            if let w = c.weightKg { weight = formatNumber(pounds ? kgToPounds(w) : w) }
            note = c.note ?? ""
            items = c.items
        }
    }

    private func use(_ kept: [PulseItem], _ c: Double?) {
        items = items.filter { x in !kept.contains { $0.symptom == x.symptom && $0.attribute == x.attribute } } + kept
        for i in kept { ratings["\(i.symptom):\(i.attribute)"] = max(ratings["\(i.symptom):\(i.attribute)"] ?? 0, i.value) }
        if let c { fahrenheit = false; temp = formatNumber(c) }
        reading = nil
    }

    private func save() {
        let raw = temp.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        var c: Double?
        tempError = false
        if !raw.isEmpty {
            if let n = Double(raw), let v = cleanTemperature(fahrenheit ? fahrenheitToCelsius(n) : n) { c = v } else { tempError = true }
        }
        let rawWeight = weight.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        var kg: Double?
        weightError = false
        if !rawWeight.isEmpty {
            if let n = Double(rawWeight), let v = cleanWeight(pounds ? poundsToKg(n) : n) { kg = v } else { weightError = true }
        }
        if tempError || weightError { return }
        var map: PulseRatings = [:]
        for (k, n) in ratings where n > 0 {
            let parts = k.split(separator: ":").map(String.init)
            map[parts[0], default: [:]][parts[1]] = n
        }
        app.pulse.save(CheckInDraft(ratings: map, temperatureC: c, note: note, items: items, weightKg: kg))
        onSaved()
    }
}

private struct ReadingBox: View {
    let reading: TextReading
    let onUse: ([PulseItem], Double?) -> Void
    let onDiscard: () -> Void
    @State private var keep: Set<Int> = []
    @State private var keepTemp = true

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(t("pulse_reading_title")).bold()
            Muted(t("pulse_reading_lede"))
            ForEach(Array(reading.items.enumerated()), id: \.offset) { i, item in
                Toggle(isOn: Binding(get: { keep.contains(i) }, set: { if $0 { keep.insert(i) } else { keep.remove(i) } })) {
                    VStack(alignment: .leading) {
                        Text(t("pulse_reading_item", ["symptom": key("pulse_symptoms_\(item.symptom)", item.symptom), "level": levelLabel(item.attribute, item.value)]))
                        Muted(t("pulse_reading_from", ["quote": item.quote]))
                    }
                }.tapTarget()
            }
            if let temp = reading.temperature {
                Toggle(isOn: $keepTemp) {
                    VStack(alignment: .leading) {
                        Text(t("pulse_reading_temperature", ["value": "\(formatNumber(temp.celsius)) °C"]))
                        Muted(t("pulse_reading_from", ["quote": temp.quote]))
                    }
                }.tapTarget()
            }
            if reading.rejected > 0 { Muted(t("pulse_reading_dropped", ["count": reading.rejected])) }
            Muted(t(reading.model ? "pulse_reading_onDevice" : "pulse_reading_ruleOnly"))
            ButtonRow {
                Button(t("pulse_reading_use")) {
                    onUse(reading.items.enumerated().filter { keep.contains($0.offset) }.map(\.element), keepTemp ? reading.temperature?.celsius : nil)
                }.buttonStyle(.borderedProminent).tapTarget()
                Button(t("pulse_reading_discard"), action: onDiscard).tapTarget()
            }
        }
        .accessibilityElement(children: .contain)
        .onAppear { keep = Set(reading.items.indices); keepTemp = reading.temperature != nil }
    }
}

private struct ClinicForm: View {
    @Environment(AppModel.self) private var app
    let initial: ClinicContact?
    let onDone: () -> Void
    @State private var name = ""
    @State private var after = ""
    @State private var day = ""
    @State private var invalid = false

    var body: some View {
        Card(title: t("pulse_clinic_title")) {
            Muted(t("pulse_clinic_lede"))
            TextField(t("pulse_clinic_name"), text: $name).textFieldStyle(.roundedBorder).textContentType(.organizationName)
            TextField(t("pulse_clinic_afterHours"), text: $after).textFieldStyle(.roundedBorder).keyboardType(.phonePad)
            Muted(t(invalid ? "pulse_clinic_invalid" : "pulse_clinic_afterHoursHint"))
            TextField(t("pulse_clinic_daytime"), text: $day).textFieldStyle(.roundedBorder).keyboardType(.phonePad)
            Button(t("pulse_clinic_save")) {
                invalid = !app.pulse.setClinic(name: name, afterHours: after, daytime: day)
                if !invalid { onDone() }
            }.buttonStyle(.borderedProminent).tapTarget()
        }
        .onAppear { name = initial?.name ?? ""; after = initial?.afterHours ?? ""; day = initial?.daytime ?? "" }
    }
}

/// One bar per day; a gap is a day without a check-in. VoiceOver reads the values, day by day.
private struct Bars: View {
    let label: String
    let values: [Double?]
    let max: Double
    let high: (Double) -> Bool
    let describe: (Double) -> String
    let days: [String]

    var body: some View {
        let summary = values.enumerated().map { i, v in
            v.map { t("pulse_trends_dayValue", ["date": formatDate(days[i]), "value": describe($0)]) } ?? t("pulse_trends_noEntry", ["date": formatDate(days[i])])
        }.joined(separator: "; ")
        VStack(alignment: .leading, spacing: 4) {
            Text(label).bold()
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(Array(values.enumerated()), id: \.offset) { _, v in
                    let fraction = v.map { Swift.max(0.03, Swift.min(1, $0 / max)) } ?? 0.03
                    RoundedRectangle(cornerRadius: 2)
                        .fill(v == nil ? Color.secondary.opacity(0.2) : high(v!) ? Color.red : Brand.primary)
                        .frame(maxWidth: .infinity)
                        .frame(height: 64 * fraction)
                }
            }
            .frame(height: 64, alignment: .bottom)
            HStack { Muted(formatDate(days.first ?? "")); Spacer(); Muted(formatDate(days.last ?? "")) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label). \(summary)")
    }
}

private struct Trends: View {
    let checkins: [CheckIn]
    let today: String
    var body: some View {
        let days = lastDays(today, trendDays)
        Card(title: t("pulse_trends_title")) {
            if checkins.isEmpty { Muted(t("pulse_trends_none")) } else {
                Muted(t("pulse_trends_lede"))
                if let w = weightChange(checkins, today) {
                    // Shown in the unit the check-in offers first (pounds where the US system is used).
                    let lb = Locale.current.measurementSystem == .us
                    let mass = { (kg: Double) in lb ? "\(formatNumber(kgToPounds(kg))) lb" : "\(formatNumber(kg)) kg" }
                    Text(t("pulse_trends_weight", ["from": mass(w.fromKg), "fromDate": formatDate(w.fromDate), "to": mass(w.toKg), "toDate": formatDate(w.toDate)]))
                }
                let temps = temperatureSeries(checkins, today, trendDays)
                if temps.contains(where: { $0 != nil }) {
                    Bars(label: t("pulse_trends_temperature"), values: temps.map { $0.map { Swift.max(0, $0 - 35) } }, max: 5,
                         high: { $0 + 35 >= feverC }, describe: { "\(formatNumber($0 + 35)) °C" }, days: days)
                    Muted(t("pulse_trends_feverLine"))
                }
                ForEach(pulseSymptoms, id: \.self) { s in
                    let series = symptomSeries(checkins, s, today, trendDays)
                    if series.contains(where: { ($0 ?? 0) > 0 }) {
                        Bars(label: key("pulse_symptoms_\(s)", s), values: series.map { $0.map(Double.init) }, max: 4,
                             high: { $0 >= 3 }, describe: { levelLabel("severity", Int($0)) }, days: days)
                    }
                }
            }
        }
    }
}

private struct StoryCard: View {
    @Environment(PatientController.self) private var patient
    let story: SymptomStory
    var body: some View {
        Card(title: t("pulse_story_briefTitle")) {
            Muted(t("pulse_story_period", ["from": formatDate(story.from), "to": formatDate(story.to)]))
            if story.logged == 0 { Text(t("pulse_story_empty")) } else {
                Text(t("pulse_story_logged", ["count": story.logged]))
                Text(t("pulse_story_redDays", ["count": story.red]))
                Text(t("pulse_story_amberDays", ["count": story.amber]))
                Text(story.temperature.max.map { t("pulse_story_temperatureMax", ["value": "\(formatNumber($0)) °C"]) } ?? t("pulse_story_temperatureNone"))
                Text(t("pulse_story_feverDays", ["count": story.temperature.feverDays]))
                if story.symptoms.isEmpty { Text(t("pulse_story_noSymptoms")) }
                ForEach(story.symptoms, id: \.symptom) { s in
                    Text("\(key("pulse_symptoms_\(s.symptom)", s.symptom)): \(s.values.map { $0.map(String.init) ?? "·" }.joined(separator: " ")) (\(t("pulse_story_worst")) \(s.worst))")
                }
                Muted(t("pulse_story_footer"))
            }
            StoryShareButton(story: story, demo: patient.isDemo)
        }
    }
}

private struct ReminderCard: View {
    @Environment(AppModel.self) private var app
    let setting: PulseReminderSetting?
    @State private var time = Date()

    var body: some View {
        Card(title: t("pulse_reminder_title")) {
            Muted(t("pulse_reminder_lede"))
            Toggle(t("pulse_reminder_enable"), isOn: Binding(get: { setting?.enabled == true }, set: { on in Task { await app.pulse.setReminder(on, time: hhmm(time)) } }))
                .tapTarget()
            DatePicker(t("pulse_reminder_time"), selection: $time, displayedComponents: .hourAndMinute)
                .onChange(of: time) { _, v in if setting?.enabled == true { Task { await app.pulse.setReminder(true, time: hhmm(v)) } } }
        }
        .onAppear {
            if let (h, m) = reminderTime(setting?.time ?? defaultReminderTime) {
                time = Calendar.current.date(from: DateComponents(hour: h, minute: m)) ?? Date()
            }
        }
    }

    private func hhmm(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", c.hour ?? 19, c.minute ?? 0)
    }
}
