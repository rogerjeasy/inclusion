// Guided Fact Interview (REC-12; mirror apps/web/src/ui/pages/InterviewPage.tsx): one question at a
// time. Pick an answer, or type it in your own words and the AI on this device reads it (the words
// never leave the device). Nothing is saved until the person confirms; skipped questions become
// questions for the care team.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

struct InterviewView: View {
    @Environment(PatientController.self) private var patient
    @State private var startKnown: Set<String>?
    @State private var visited: [String] = []
    @State private var answered = 0
    var body: some View {
        let plan = interviewPlan(patient.state.facts)
        let known = startKnown ?? Set(plan.filter(\.known).map(\.id))
        let asked = plan.filter { !known.contains($0.id) }
        let current = asked.first { !visited.contains($0.id) }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("interview_eyebrow"), title: t("interview_title"), lede: t("interview_lede"))
                if let current {
                    let position = (asked.firstIndex { $0.id == current.id } ?? 0) + 1
                    VStack(alignment: .leading, spacing: 6) {
                        Text(t("interview_progress", ["n": position, "total": asked.count])).font(.footnote).foregroundStyle(.secondary)
                        ProgressView(value: Double(position - 1), total: Double(max(1, asked.count))).accessibilityHidden(true)
                    }
                    .accessibilityElement(children: .combine)
                    InterviewStepView(id: current.id) { input, quote in
                        patient.answerInterview(current.id, input, quote: quote)
                        answered += 1
                        next(current.id)
                    } onSkip: { next(current.id) }
                    .id(current.id)
                    if !visited.isEmpty { Button(t("interview_back")) { visited.removeLast() }.tapTarget() }
                } else {
                    Card(title: t("interview_doneTitle")) {
                        Text(t("interview_doneBody"))
                        Muted(t("interview_answered", ["count": answered]))
                        ButtonRow {
                            NavigationLink(t("interview_toFacts")) { FactsView() }.buttonStyle(.borderedProminent).tapTarget()
                            NavigationLink(t("interview_toResults")) { ResultsView() }.buttonStyle(.bordered).tapTarget()
                            if !visited.isEmpty { Button(t("interview_restart")) { visited = [] }.tapTarget() }
                        }
                    }
                }
            }
            .padding()
        }
        .onAppear { if startKnown == nil { startKnown = Set(plan.filter(\.known).map(\.id)) } }
    }

    private func next(_ id: String) { visited = visited.filter { $0 != id } + [id] }
}

struct InterviewStepView: View {
    @Environment(PatientController.self) private var patient
    let id: String
    let onSave: (FactInput, String?) -> Void
    let onSkip: () -> Void
    @State private var text = ""
    @State private var date = Date()
    @State private var picked = Set<String>()
    @State private var complete = false
    @State private var error: String?
    var body: some View {
        let def = FactCatalog.def(id)
        let existing = patient.state.facts[id]
        VStack(alignment: .leading, spacing: 12) {
            Text(key("interview_q_\(id)", factLabel(id))).font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Muted(key("interview_help_\(id)", ""))
            if let existing, existing.status == .CONFIRMED {
                ButtonRow {
                    Label(t("interview_known", ["value": valueLabel(id, existing.value)]), systemImage: "checkmark").font(.callout)
                    Button(t("interview_keep"), action: onSkip).tapTarget()
                }
            }
            switch def?.kind {
            case .enum?, .boolean?:
                let options: [(String, JSONValue)] = id == "ecog" ? [] :
                    def?.kind == .boolean ? [(t("facts_yes"), JSONValue.bool(true)), (t("facts_no"), JSONValue.bool(false))] : (def?.domain ?? []).map { (key("values_\($0)", $0), JSONValue.string($0)) }
                ForEach(Array(options.enumerated()), id: \.offset) { _, o in
                    Button { onSave(FactInput(value: o.1), nil) } label: { Text(o.0).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading) }.buttonStyle(.bordered)
                }
            case .integer? where id == "ecog":
                ForEach(0..<5) { n in
                    Button { onSave(FactInput(value: .number(Double(n)), observedAt: patient.today), nil) } label: {
                        Text(t("interview_ecog\(n)")).multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }.buttonStyle(.bordered)
                }
            case .integer?, .number?:
                TextField(t("facts_value") + (def?.unit.map { " (\($0))" } ?? ""), text: $text).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
                Button(t("interview_save")) { saveNumber(def) }.buttonStyle(.borderedProminent).tapTarget()
            case .date?:
                DatePicker(t("facts_date"), selection: $date, in: ...Date(), displayedComponents: .date)
                Button(t("interview_save")) { onSave(FactInput(value: .string(isoDay(date))), nil) }.buttonStyle(.borderedProminent).tapTarget()
            case .set?:
                ForEach(def?.domain ?? [], id: \.self) { v in
                    Toggle(key("values_\(v)", v), isOn: Binding(get: { picked.contains(v) }, set: { if $0 { picked.insert(v) } else { picked.remove(v) } }))
                }
                Toggle(t("facts_listComplete"), isOn: $complete)
                Muted(t("facts_listCompleteHint"))
                Button(t("interview_save")) { onSave(FactInput(value: .set((def?.domain ?? []).filter { picked.contains($0) }), complete: complete), nil) }
                    .buttonStyle(.borderedProminent).tapTarget()
            case nil: EmptyView()
            }
            if let error { Banner(text: error, tone: .error) }
            Button(t("interview_skip"), action: onSkip).tapTarget()
            if acceptsFreeText(id) { OwnWords(id: id, onConfirm: { r in
                onSave(FactInput(value: r.value, observedAt: def?.maxAgeMonths != nil ? patient.today : nil), r.quote)
            }) }
        }
    }

    private func saveNumber(_ def: FactDef?) {
        guard let def, let n = Double(text.replacingOccurrences(of: ",", with: ".")), (def.minimum.map { n >= $0 } ?? true), (def.maximum.map { n <= $0 } ?? true),
              def.kind == .number || n.rounded() == n else {
            error = t("facts_invalidNumber", ["min": formatNumber(def?.minimum ?? 0), "max": formatNumber(def?.maximum ?? 0)])
            return
        }
        onSave(FactInput(value: .number(n), observedAt: def.maxAgeMonths != nil ? patient.today : nil), nil)
    }
}

/// The person's own words, read by the AI on this device; the reading waits for their yes.
struct OwnWords: View {
    @Environment(PatientController.self) private var patient
    let id: String
    let onConfirm: (InterviewReading) -> Void
    @State private var text = ""
    @State private var reading: DeviceAnswer<InterviewReading>?
    @State private var busy = false
    var body: some View {
        Card(title: t("interview_ownWords")) {
            if !patient.settings.featureInterviewModel { TurnedOff() }
            else if patient.modelAvailability != .available { Muted(t("interview_noModel")) }
            else {
                TextField(t("interview_ownWords"), text: $text, axis: .vertical).lineLimit(2...5).textFieldStyle(.roundedBorder)
                Muted(t("interview_ownWordsHint") + (patient.isDemo ? " " + t("interview_demoHint") : ""))
                Button { Task { busy = true; reading = await patient.readInterviewAnswer(id, text); busy = false } } label: {
                    Label(t("interview_read"), systemImage: "iphone")
                }
                .buttonStyle(.bordered).disabled(busy || text.trimmingCharacters(in: .whitespaces).isEmpty).tapTarget()
                switch reading {
                case .ok(let r)?:
                    VStack(alignment: .leading, spacing: 6) {
                        Text(t("interview_understood", ["value": valueLabel(id, r.value)])).font(.headline)
                        Muted(t("interview_basedOn", ["quote": r.quote]))
                        ButtonRow {
                            Button(t("interview_confirm")) { onConfirm(r) }.buttonStyle(.borderedProminent).tapTarget()
                            Button(t("interview_notRight")) { reading = nil }.tapTarget()
                        }
                    }
                    .accessibilityElement(children: .contain)
                case .notUnderstood?: Banner(text: t("interview_notUnderstood"), tone: .warning)
                case .unavailable?: Muted(t("interview_noModel"))
                case .off?: TurnedOff()
                case nil: EmptyView()
                }
            }
        }
    }
}
