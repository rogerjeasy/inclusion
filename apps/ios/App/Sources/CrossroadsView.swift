// Crossroads (mirror apps/web/src/ui/pages/CrossroadsPage.tsx): two to four paths, each with the
// trial doors it leaves open, its burden, travel and a timeline, then a table with cell IDs, a
// summary in plain words (template, or the on-device model's cited sentences), saving and the
// Keep-doors-open section of the brief. For a conversation with the oncologist: never a
// recommendation, no survival or efficacy numbers.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

private func months(_ n: Int) -> String { t(n == 1 ? "crossroads_monthsOne" : "crossroads_monthsOther", ["n": n]) }

/// A travel time in the device language's short units: "45 min", "2 hr", "9 hr, 20 min".
func crossroadsDuration(_ minutes: Int) -> String {
    Duration.seconds(Int64(max(0, minutes)) * 60).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated))
}

private func kindKey(_ k: CrossroadsPathKind) -> String {
    switch k {
    case .therapy: "crossroads_kindTHERAPY"
    case .trial: "crossroads_kindTRIAL"
    case .trialOnDate: "crossroads_kindTRIAL_ON_DATE"
    case .watch: "crossroads_kindWATCH"
    }
}

/// What a path is, in a few words: the drug or class, the trial, or waiting.
func crossroadsPathName(_ kind: CrossroadsPathKind, label: String?, therapyClass: String?, nctId: String?) -> String {
    switch kind {
    case .watch: return t("crossroads_kindWATCH")
    case .therapy:
        let cls = therapyClass.map { key("values_\($0)", $0) }
        if let label, label != therapyClass { return cls.map { "\(label) (\($0))" } ?? label }
        return cls ?? t("crossroads_kindTHERAPY")
    case .trial, .trialOnDate: return "\(t(kindKey(kind))): \(nctId ?? "")"
    }
}

private let rowKey: [CellRow: String] = [
    .open: "crossroads_rowOpen", .closed: "crossroads_rowClosed", .after: "crossroads_rowAfter", .dates: "crossroads_rowDates",
    .start: "crossroads_rowStart", .stop: "crossroads_rowStop", .visits: "crossroads_rowVisits", .trip: "crossroads_rowTrip", .travel: "crossroads_rowTravel",
    .distance: "crossroads_rowDistance", .biopsy: "crossroads_rowBiopsy", .placebo: "crossroads_rowPlacebo",
]

struct CrossroadsView: View {
    @Environment(PatientController.self) private var patient
    /// Opened from Door Check: the drug just checked is path A.
    var seed: TherapySeed?
    @State private var paths: [PathSpec] = []
    @State private var stop = crossroadsDefaultStopMonths
    @State private var scenarioId: String?
    @State private var name = ""
    @State private var notice: String?
    @State private var narrative: [NarrativeSentence]?
    @State private var note = "crossroads_summaryTemplate"

    var body: some View {
        let table = patient.crossroadsCompare(paths, stopAfterMonths: stop)
        List {
            if patient.isDemo { Section { Synthetic() } }
            Section {
                Header(eyebrow: t("crossroads_eyebrow"), title: t("crossroads_title"), lede: t("crossroads_lede"))
                Banner(text: t("crossroads_conversation"))
            }
            if patient.insights == nil {
                Section { Text(t("crossroads_emptyTitle")).font(.headline); Muted(t("crossroads_emptyBody")) }
            } else {
                if patient.isDemo, let drug = paths.first(where: { $0.kind == .therapy && $0.label != nil })?.label {
                    Section { Muted(t("crossroads_demoStory", ["drug": drug])) }
                }
                ForEach(Array(paths.enumerated()), id: \.offset) { i, spec in
                    PathEditorSection(letter: pathLetter(i), spec: spec, canRemove: paths.count > crossroadsMinPaths,
                                      onChange: { s in notice = nil; paths[i] = s }, onRemove: { notice = nil; paths.remove(at: i) })
                }
                Section {
                    if paths.count < crossroadsMaxPaths {
                        Button(t("crossroads_addPath")) { notice = nil; paths.append(PathSpec(kind: .watch)) }.tapTarget()
                    }
                    Picker(t("crossroads_stop"), selection: $stop) { ForEach(crossroadsStopChoices, id: \.self) { Text(months($0)).tag($0) } }
                }
                if let table {
                    let span = max(1, table.columns.flatMap { $0.outcome.timeline.map(\.day) }.max() ?? 1)
                    ForEach(table.columns, id: \.letter) { c in PathCardSection(column: c, months: table.stopAfterMonths, span: span) }
                    summary(table)
                    tableSection(table)
                    keep(table)
                } else {
                    Section { Banner(text: t("crossroads_needTwo")) }
                }
            }
            if !patient.state.crossroads.isEmpty {
                Section(t("crossroads_savedTitle")) {
                    ForEach(patient.state.crossroads) { s in
                        let label = s.name.isEmpty ? t("crossroads_untitled", ["date": formatDate(s.savedAt)]) : s.name
                        HStack {
                            Text(label).font(.body.weight(.semibold))
                            Spacer()
                            Button(t("crossroads_load")) { paths = s.paths; stop = s.stopAfterMonths; scenarioId = s.id; name = s.name; notice = nil }.tapTarget()
                            Button(role: .destructive) { patient.removeCrossroads(s.id) } label: { Image(systemName: "trash") }
                                .accessibilityLabel(t("crossroads_delete", ["name": label])).tapTarget()
                        }
                    }
                }
            }
            Section {
                Muted(t("crossroads_notAdvice"))
                if let table { Muted(t("crossroads_asOf", ["date": formatDate(table.now)])) }
            }
        }
        .onAppear {
            guard paths.isEmpty else { return }
            let defaults = patient.crossroadsDefaults()
            paths = if let seed, !defaults.isEmpty { withTherapy(defaults, seed) } else { defaults }
        }
        .onChange(of: paths) { narrative = nil; note = "crossroads_summaryTemplate" }
        .onChange(of: stop) { narrative = nil; note = "crossroads_summaryTemplate" }
        .navigationTitle(t("crossroads_nav"))
    }

    @ViewBuilder private func summary(_ table: ComparisonTable) -> some View {
        Section(t("crossroads_summaryTitle")) {
            if let narrative {
                ForEach(Array(narrative.enumerated()), id: \.offset) { _, s in Text("\(s.text) [\(s.cites.joined(separator: ", "))]") }
                Muted(t("crossroads_summaryDevice"))
            } else {
                ForEach(Array(templateSentences(table).enumerated()), id: \.offset) { _, s in
                    var params: [String: Any] = ["letter": s.letter]
                    let _ = s.params.forEach { params[$0.key] = formatNumber(Double($0.value)) }
                    Text(t(s.key, params) + " [\(s.cites.joined(separator: ", "))]")
                }
                Muted(t(note))
                if patient.modelAvailability == .available && note == "crossroads_summaryTemplate" {
                    Button(t("crossroads_writeOnDevice")) {
                        Task {
                            let lang = Locale.current.language.languageCode?.identifier ?? "en"
                            switch await patient.narrateCrossroads(table, language: lang) {
                            case .ok(let s) where !s.isEmpty: narrative = s
                            case .ok: note = "crossroads_deviceNothing"
                            default: note = "crossroads_deviceUnavailable"
                            }
                        }
                    }.tapTarget()
                }
            }
        }
    }

    @ViewBuilder private func tableSection(_ table: ComparisonTable) -> some View {
        Section(t("crossroads_tableTitle")) {
            Muted(t("crossroads_tableCaption"))
            ForEach(CellRow.allCases, id: \.self) { row in
                VStack(alignment: .leading, spacing: 4) {
                    Text(t(rowKey[row] ?? row.rawValue)).font(.subheadline.weight(.semibold))
                    ForEach(table.columns, id: \.letter) { c in
                        let cell = c.cell(row)
                        HStack {
                            Text("\(t("crossroads_pathLabel", ["letter": c.letter])): \(show(cell))")
                            Spacer()
                            Text(cell.id).font(.caption.monospaced()).foregroundStyle(.secondary)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            Muted(t("crossroads_travelNote"))
        }
    }

    private func show(_ c: Cell) -> String {
        guard let v = c.value else { return t("crossroads_notListed") }
        switch c.row {
        case .start, .stop: return formatDate(v)
        case .biopsy, .placebo: return burdenValue(v)
        case .trip, .travel: return Int(v).map(crossroadsDuration) ?? v
        case .distance: return t("common_km", ["km": v])
        default: return v
        }
    }

    @ViewBuilder private func keep(_ table: ComparisonTable) -> some View {
        Section(t("crossroads_keepTitle")) {
            TextField(t("crossroads_saveName"), text: $name)
            Button(t("crossroads_save")) {
                let id = scenarioId ?? "s\(String(Int(Date().timeIntervalSince1970 * 1000), radix: 36))"
                patient.saveCrossroads(CrossroadsScenario(id: id, name: String(name.trimmingCharacters(in: .whitespaces).prefix(80)),
                                                          savedAt: ISO8601DateFormatter().string(from: Date()), stopAfterMonths: stop, paths: paths))
                scenarioId = id
                notice = t("crossroads_saved")
            }.tapTarget()
            Button(t("crossroads_addToBrief")) { patient.setCrossroadsBrief(table); notice = t("crossroads_addedToBrief") }.buttonStyle(.borderedProminent).tapTarget()
            if patient.state.crossroadsBrief != nil { NavigationLink(t("crossroads_openBrief")) { BriefView() } }
            if let notice { Banner(text: notice, tone: .success) }
        }
    }
}

private struct PathEditorSection: View {
    @Environment(PatientController.self) private var patient
    let letter: String
    let spec: PathSpec
    let canRemove: Bool
    let onChange: (PathSpec) -> Void
    let onRemove: () -> Void
    @State private var drug = ""
    @State private var unknown = false

    var body: some View {
        let open = patient.insights?.results.ranking ?? []
        let dated = patient.insights?.calendar ?? []
        Section(t("crossroads_pathLabel", ["letter": letter])) {
            Picker(t("crossroads_kind"), selection: Binding(get: { spec.kind }, set: { k in
                drug = ""; unknown = false
                let nct: String? = switch k { case .trial: open.first; case .trialOnDate: dated.first?.nctId; default: nil }
                onChange(PathSpec(kind: k, nctId: nct))
            })) { ForEach(CrossroadsPathKind.allCases, id: \.self) { Text(t(kindKey($0))).tag($0) } }
            switch spec.kind {
            case .therapy:
                TextField(t("crossroads_drug"), text: Binding(get: { drug.isEmpty ? (spec.label ?? "") : drug }, set: { text in
                    drug = text
                    let found = text.trimmingCharacters(in: .whitespaces).isEmpty ? nil : patient.crossroadsDrug(text)
                    unknown = !text.trimmingCharacters(in: .whitespaces).isEmpty && found == nil
                    if let found { onChange(PathSpec(kind: .therapy, therapyClass: found.therapyClass, label: found.name)) }
                }))
                Muted(t("crossroads_drugHint"))
                if unknown { Banner(text: t("crossroads_unknownDrug"), tone: .warning) }
                Picker(t("crossroads_orClass"), selection: Binding(get: { spec.therapyClass ?? "" }, set: { c in
                    drug = ""; unknown = false
                    onChange(c.isEmpty ? PathSpec(kind: .therapy) : PathSpec(kind: .therapy, therapyClass: c))
                })) {
                    Text(t("facts_choose")).tag("")
                    ForEach(FactCatalog.def("prior_therapy_classes")?.domain ?? [], id: \.self) { Text(key("values_\($0)", $0)).tag($0) }
                }
            case .trial:
                if open.isEmpty { Muted(t("crossroads_noTrials")) } else {
                    Picker(t("crossroads_trial"), selection: Binding(get: { spec.nctId ?? "" }, set: { onChange(PathSpec(kind: .trial, nctId: $0)) })) {
                        ForEach(open, id: \.self) { Text($0).tag($0) }
                    }
                }
            case .trialOnDate:
                if dated.isEmpty { Muted(t("crossroads_noDates")) } else {
                    Picker(t("crossroads_trialOnDate"), selection: Binding(get: { spec.nctId ?? "" }, set: { onChange(PathSpec(kind: .trialOnDate, nctId: $0)) })) {
                        ForEach(dated, id: \.nctId) { c in Text(t("crossroads_dateOption", ["nctId": c.nctId, "date": formatDate(c.date)])).tag(c.nctId) }
                    }
                }
            case .watch: EmptyView()
            }
            if canRemove { Button(t("crossroads_removePath", ["letter": letter]), role: .destructive, action: onRemove).tapTarget() }
        }
    }
}

private struct PathCardSection: View {
    let column: PathColumn
    let months: Int
    let span: Int

    var body: some View {
        let c = column
        Section("\(t("crossroads_pathLabel", ["letter": c.letter])): \(crossroadsPathName(c.kind, label: c.label, therapyClass: c.therapyClass, nctId: c.nctId))") {
            if let title = c.trialTitle { Muted(title) }
            if c.status != .ok {
                Muted(t(c.status == .noDate ? "crossroads_statusNO_DATE" : c.status == .unknownTrial ? "crossroads_statusUNKNOWN_TRIAL" : "crossroads_statusUNKNOWN_CLASS"))
            } else {
                let n = { (r: CellRow) in Int(c.cell(r).value ?? "") ?? 0 }
                Text(t("crossroads_headline", ["closed": n(.closed), "open": n(.open), "after": n(.after), "months": CrossroadsViewMonths.text(months)])).font(.headline)
                Text("\(t("crossroads_rowDates")): \(n(.dates))")
                if let g = c.outcome.ownGroup { Muted(t("crossroads_ownTrial", ["group": key("groups_\(g.rawValue)")])) }
                TimelineBar(column: c, span: span)
                ForEach(Array(c.outcome.timeline.enumerated()), id: \.offset) { _, e in
                    if let line = eventLine(e) { Text("• \(line)").font(.footnote) }
                }
                Text(t("crossroads_burden")).font(.subheadline.weight(.semibold))
                switch c.kind {
                case .therapy: Muted(t("crossroads_therapyBurden"))
                case .watch: Muted(t("crossroads_watchBurden"))
                default:
                    if c.burden.isEmpty { Muted(t("crossroads_noBurden")) }
                    ForEach(c.burden, id: \.item) { b in Text("• \(key("burden_\(b.item)")): \(burdenValue(b.value))") }
                }
                Text(t("crossroads_travel")).font(.subheadline.weight(.semibold))
                Muted(travelText(c))
                if let tr = c.outcome.travel, c.kind != .therapy, c.kind != .watch {
                    Muted(t("crossroads_travelTrip", ["duration": crossroadsDuration(tr.roundTripMinutes)]))
                }
                doors(t("crossroads_closedList"), c.closed, quotes: true)
                doors(t("crossroads_stillOpenList"), c.stillOpen)
                doors(t("crossroads_openedList"), c.opened)
                if !c.opensOn.isEmpty {
                    Text("\(t("crossroads_datesList")) (\(c.opensOn.count))").font(.subheadline.weight(.semibold))
                    ForEach(c.opensOn, id: \.nctId) { d in NavigationLink("\(d.title) (\(d.nctId)): \(formatDate(d.date))") { TrialView(id: d.nctId) } }
                }
            }
        }
    }

    private func travelText(_ c: PathColumn) -> String {
        if c.kind == .therapy || c.kind == .watch { return t("crossroads_usualClinic") }
        guard let tr = c.outcome.travel else { return t("crossroads_noTravel") }
        let km = Int((tr.km).rounded())
        return tr.monthlyMinutes.map { t("crossroads_travelLine", ["km": km, "duration": crossroadsDuration($0)]) } ?? t("crossroads_travelKmOnly", ["km": km])
    }

    private func eventLine(_ e: CrossroadsEvent) -> String? {
        switch e.kind {
        case .today: nil
        case .start: e.day == 0 ? t("crossroads_startToday") : t("crossroads_startOn", ["date": formatDate(e.date)])
        case .stop: column.kind == .watch ? t("crossroads_checkOn", ["date": formatDate(e.date)]) : t("crossroads_stopOn", ["date": formatDate(e.date)])
        case .opens: t("crossroads_opensOn", ["nctId": e.nctId ?? "", "date": formatDate(e.date)])
        }
    }

    @ViewBuilder private func doors(_ title: String, _ list: [DoorRef], quotes: Bool = false) -> some View {
        if !list.isEmpty {
            DisclosureGroup("\(title) (\(list.count))") {
                ForEach(list, id: \.nctId) { d in
                    NavigationLink { TrialView(id: d.nctId) } label: {
                        VStack(alignment: .leading) {
                            Text("\(d.title) (\(d.nctId))")
                            if quotes, let s = d.spans.first { Text("\(t("crossroads_because")) “\(s.prefix(200))”").italic().font(.footnote) }
                        }
                    }
                }
            }
        }
    }
}

enum CrossroadsViewMonths { static func text(_ n: Int) -> String { months(n) } }

/// The bar is decoration; the events are listed in words underneath.
private struct TimelineBar: View {
    let column: PathColumn
    let span: Int
    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            let x = { (day: Int) in CGFloat(min(day, span)) / CGFloat(span) * w * 0.96 + w * 0.02 }
            ZStack(alignment: .leading) {
                Capsule().fill(.quaternary).frame(height: 4)
                if let s = column.outcome.timeline.first(where: { $0.kind == .start }), let e = column.outcome.timeline.first(where: { $0.kind == .stop }) {
                    Capsule().fill(Brand.primary).frame(width: max(4, x(e.day) - x(s.day)), height: 10).offset(x: x(s.day))
                }
                ForEach(Array(column.outcome.timeline.enumerated()), id: \.offset) { _, ev in
                    Circle().fill(ev.kind == .opens ? Color.green : Brand.primary).frame(width: 10, height: 10).offset(x: x(ev.day) - 5)
                }
            }
            .frame(height: 20)
        }
        .frame(height: 20)
        .accessibilityHidden(true)
    }
}

/// The Keep-doors-open section of the brief PDF, from the saved JSON: (text, is a heading or path line).
func crossroadsBriefLines(_ json: JSONValue?) -> [(text: String, strong: Bool)] {
    guard let paths = json?["paths"]?.arrayValue, !paths.isEmpty else { return [] }
    let stop: Int = if case .number(let n)? = json?["stopAfterMonths"] { Int(n) } else { crossroadsDefaultStopMonths }
    var out: [(String, Bool)] = [(t("crossroads_briefIntro"), false)]
    func count(_ v: JSONValue?) -> Int { v?.arrayValue?.count ?? 0 }
    for p in paths {
        guard let kind = p["kind"]?.stringValue.flatMap(CrossroadsPathKind.init(rawValue:)) else { continue }
        out.append(("\(t("crossroads_pathLabel", ["letter": p["letter"]?.stringValue ?? ""])): \(crossroadsPathName(kind, label: p["label"]?.stringValue, therapyClass: p["therapyClass"]?.stringValue, nctId: p["nctId"]?.stringValue))", true))
        let open: Int = if case .number(let n)? = p["openNow"] { Int(n) } else { 0 }
        out.append((t("crossroads_briefLine", ["closed": count(p["closed"]), "open": open, "months": months(stop), "after": count(p["stillOpen"]) + count(p["opened"]), "dates": count(p["opensOn"])]), false))
        if case .number(let km)? = p["km"] {
            let line = if case .number(let m)? = p["monthlyMinutes"] { t("crossroads_travelLine", ["km": Int(km), "duration": crossroadsDuration(Int(m))]) } else { t("crossroads_travelKmOnly", ["km": Int(km)]) }
            out.append((line, false))
        }
        let closed = (p["closed"]?.arrayValue ?? []).map { d in (d["nctId"]?.stringValue ?? "") + (d["spans"]?.arrayValue?.first?.stringValue.map { ": \($0.prefix(160))" } ?? "") }
        if !closed.isEmpty { out.append((t("crossroads_briefClosed") + " " + closed.joined(separator: "; "), false)) }
        let dates = (p["opensOn"]?.arrayValue ?? []).map { "\($0["nctId"]?.stringValue ?? ""): \(formatDate($0["date"]?.stringValue ?? ""))" }
        if !dates.isEmpty { out.append((t("crossroads_briefDates") + " " + dates.joined(separator: "; "), false)) }
    }
    out.append((t("crossroads_notAdvice"), false))
    return out
}
