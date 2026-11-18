// Planning tools over the public trial list, as on the web: saved trials and Compare (UX-07,
// MAT-12), Browse without records (TRI-09) and the plain-language glossary (UX-03). Everything here
// is computed on the device from the bundle everyone downloads; nothing is sent.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import SwiftUI

/// The glossary's term patterns, shared with web and Android (packages/conformance/records).
enum SharedGlossary {
    static let shared: Glossary? = {
        guard let url = Bundle.main.url(forResource: "records", withExtension: nil)?.appendingPathComponent("glossary.json"),
              let text = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        return Glossary(json: text)
    }()
}

private struct TermID: Identifiable { let id: String }

/// Text whose glossary terms open a short explanation (first mention of each term only).
struct GlossaryText: View {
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
                Alert(title: Text(key("glossary_terms_\(term.id)_name", term.id)), message: Text(key("glossary_terms_\(term.id)_body", "")), dismissButton: .default(Text(t("common_close"))))
            }
    }
    private var attributed: AttributedString {
        guard let g = SharedGlossary.shared else { return AttributedString(text) }
        var out = AttributedString()
        for s in g.segments(text) {
            var part = AttributedString(s.text)
            if let term = s.term, let url = URL(string: "inclusion-term://\(term)") {
                part.link = url
                part.underlineStyle = .single
            }
            out += part
        }
        return out
    }
}

struct GlossaryView: View {
    @State private var query = ""
    private var entries: [(id: String, name: String, body: String)] {
        (SharedGlossary.shared?.ids ?? []).map { ($0, key("glossary_terms_\($0)_name", $0), key("glossary_terms_\($0)_body", "")) }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
    var body: some View {
        let q = query.trimmingCharacters(in: .whitespaces)
        let shown = q.isEmpty ? entries : entries.filter { "\($0.id) \($0.name) \($0.body)".localizedCaseInsensitiveContains(q) }
        List {
            Section { Header(eyebrow: t("glossary_eyebrow"), title: t("glossary_title"), lede: t("glossary_lede")) }
            Section {
                Muted(shown.isEmpty ? t("glossary_none", ["query": q]) : t("glossary_count", ["count": shown.count]))
                ForEach(shown, id: \.id) { e in
                    VStack(alignment: .leading, spacing: 4) { Text(e.name).font(.headline); Text(e.body) }
                }
            }
            Section { Muted(t("glossary_note")) }
        }
        .searchable(text: $query, prompt: t("glossary_searchHint"))
        .navigationTitle(t("glossary_title"))
    }
}

struct SavedCompareView: View {
    @Environment(PatientController.self) private var patient
    @State private var picked: [String]?
    @State private var showAll = false
    var body: some View {
        let results = patient.insights?.results
        let groups = Dictionary((results?.trials ?? []).map { ($0.nctId, $0.group) }, uniquingKeysWith: { a, _ in a })
        let saved = patient.state.saved.filter { patient.programsById[$0] != nil }
        let candidates = Array(compareCandidates(saved: patient.state.saved, results: results, known: patient.programsById).prefix(20))
        let chosen = picked ?? Array(candidates.prefix(2))
        let visible = showAll || candidates.count <= 6 ? candidates : Array((chosen + candidates.filter { !chosen.contains($0) }).prefix(max(6, chosen.count)))
        let travel = patient.state.travel
        let columns = compareColumns(chosen, programs: patient.programsById, results: results, at: travel.map { GeoPoint(lat: $0.lat, lon: $0.lon) }, today: patient.today)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if patient.isDemo { Synthetic() }
                Header(eyebrow: t("compare_eyebrow"), title: t("compare_title"), lede: t("compare_lede"))
                Card(title: t("compare_savedTitle")) {
                    if saved.isEmpty { Muted(t("compare_savedEmpty")) }
                    ForEach(saved, id: \.self) { id in
                        HStack(alignment: .top) {
                            NavigationLink { TrialView(id: id) } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    if let g = groups[id] { GroupChip(group: g) }
                                    Text(patient.programsById[id]?.title ?? id).multilineTextAlignment(.leading)
                                    Muted(id)
                                }
                            }
                            Spacer()
                            Button(t("results_unsave")) { patient.toggleSaved(id) }.buttonStyle(.borderless)
                        }
                    }
                }
                Card(title: t("compare_pickTitle")) {
                    if candidates.isEmpty { Muted(t("compare_pickEmpty")) } else {
                        Muted(t("compare_pickHelp", ["max": MAX_COMPARE]))
                        ForEach(visible, id: \.self) { id in
                            let on = chosen.contains(id)
                            let full = !on && chosen.count >= MAX_COMPARE
                            Toggle(isOn: Binding(get: { on }, set: { _ in picked = toggleCompare(chosen, id) })) {
                                VStack(alignment: .leading) {
                                    Text(patient.programsById[id]?.title ?? id)
                                    Muted(id + (groups[id].map { " · " + key("groups_\($0.rawValue)") } ?? ""))
                                }
                            }
                            .toggleStyle(.switch)
                            .disabled(full)
                        }
                        if candidates.count > 6 {
                            Button(showAll ? t("compare_showLess") : t("compare_showMore", ["count": candidates.count - visible.count])) { showAll.toggle() }
                        }
                        if chosen.count >= MAX_COMPARE { Muted(t("compare_pickFull", ["max": MAX_COMPARE])) }
                    }
                }
                Text(t("compare_tableTitle")).font(.title2.weight(.semibold))
                Banner(text: t("common_onlyTeam"))
                if columns.count < 2 { Banner(text: t("compare_needTwo")) } else {
                    ForEach(columns, id: \.nctId) { c in CompareCard(c: c) }
                }
            }.padding()
        }
        .navigationTitle(t("compare_nav"))
    }
}

/// One trial's column, as a card: phones are too narrow for a side-by-side table.
private struct CompareCard: View {
    let c: CompareColumn
    var body: some View {
        Card(title: c.title) {
            Muted(c.nctId)
            row(t("compare_rowStatus"), c.group.map { key("groups_\($0.rawValue)") } ?? t("compare_notScreened"))
            row(t("compare_rowPhase"), c.phase.map { key("phases_\($0.rawValue)") }.joined(separator: " / "))
            row(t("compare_rowDistance"), c.nearestKm.map { t("common_km", ["km": formatNumber(Double($0))]) } ?? t("common_noLocation"))
            row(t("compare_rowSites"), formatNumber(Double(c.recruitingSites)))
            row(t("compare_rowRules"), c.group == nil ? t("compare_notScreened") : t("compare_rules", ["pass": c.pass, "open": c.open, "fail": c.fail]))
            row(t("compare_rowOpen"), c.openFacts.isEmpty ? t("compare_openNone") : c.openFacts.prefix(5).map(factLabel).joined(separator: ", "))
            ForEach(["VISIT_FREQUENCY", "NEW_BIOPSY", "PLACEBO", "RANDOMIZED", "DURATION", "TRAVEL_SUPPORT", "OVERNIGHT_STAY", "INFUSIONS"], id: \.self) { item in
                row(key("burden_\(item)"), c.burden[item].map { burdenValue($0.value) } ?? t("burden_notStated"))
            }
            row(t("compare_rowUpdated"), c.lastUpdated.map { formatDate($0) + (c.stale ? " · " + t("compare_stale") : "") } ?? t("compare_notStated"))
        }
    }
    private func row(_ label: String, _ value: String) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top) { Text(label).fontWeight(.semibold).frame(maxWidth: .infinity, alignment: .leading); Text(value).frame(maxWidth: .infinity, alignment: .leading) }
            VStack(alignment: .leading, spacing: 2) { Text(label).fontWeight(.semibold); Text(value) }
        }
    }
}

struct BrowseView: View {
    @Environment(PatientController.self) private var patient
    @State private var f = BrowseFilters()
    @State private var shown = 20
    private let distances = [50, 100, 250, 500, 1000]
    var body: some View {
        let near = patient.state.travel.map { GeoPoint(lat: $0.lat, lon: $0.lon) }
        var effective = f
        if near == nil { effective.withinKm = nil }
        let items = browseTrials(patient.programs, effective, near: near)
        let groups = Dictionary((patient.insights?.results.trials ?? []).map { ($0.nctId, $0.group) }, uniquingKeysWith: { a, _ in a })
        return List {
            if patient.isDemo { Synthetic() }
            Section { Header(eyebrow: t("browse_eyebrow"), title: t("browse_title"), lede: t("browse_lede")) }
            if patient.programs.isEmpty { Banner(text: t("browse_noTrials"), tone: .warning) } else {
                Section {
                    Picker(t("browse_cancer"), selection: $f.cancer) {
                        Text(t("browse_anyCancer")).tag(String?.none)
                        ForEach(BROWSE_CANCERS, id: \.self) { Text(key("values_\($0)", $0)).tag(String?.some($0)) }
                    }
                    Picker(t("browse_phase"), selection: $f.phase) {
                        Text(t("browse_anyPhase")).tag(Phase?.none)
                        ForEach(BROWSE_PHASES, id: \.self) { Text(key("phases_\($0.rawValue)")).tag(Phase?.some($0)) }
                    }
                    if near == nil { Muted(t("browse_noLocation")) } else {
                        Picker(t("browse_distance"), selection: $f.withinKm) {
                            Text(t("browse_anywhere")).tag(Int?.none)
                            ForEach(distances, id: \.self) { km in Text(t("browse_withinKm", ["km": km])).tag(Int?.some(km)) }
                        }
                    }
                    Toggle(t("browse_noPlacebo"), isOn: $f.noPlacebo)
                    Toggle(t("browse_noBiopsy"), isOn: $f.noNewBiopsy)
                    Picker(t("browse_sort"), selection: $f.sort) {
                        Text(t("browse_sortUpdated")).tag(BrowseSort.updated)
                        if near != nil { Text(t("browse_sortDistance")).tag(BrowseSort.distance) }
                        Text(t("browse_sortPhase")).tag(BrowseSort.phase)
                    }
                    if f != BrowseFilters() { Button(t("browse_reset")) { f = BrowseFilters() } }
                } header: { Text(t("browse_burden")) }
                Section {
                    Text(t("browse_count", ["count": items.count])).fontWeight(.semibold)
                    Muted(t("browse_of", ["total": patient.programs.count]))
                    if items.isEmpty { Banner(text: t("browse_none")) }
                    // TRI-08: near-duplicate studies read as one family with several options.
                    let byId = Dictionary(items.map { ($0.program.nctId, $0) }, uniquingKeysWith: { a, _ in a })
                    ForEach(collapseFamilies(items.prefix(shown).map(\.program.nctId), patient.programsById)) { row in
                        switch row {
                        case .trial(let id): if let item = byId[id] { BrowseRow(item: item, group: groups[id]) }
                        case .family(_, let label, let members):
                            DisclosureGroup {
                                ForEach(members.compactMap { byId[$0] }, id: \.program.nctId) { BrowseRow(item: $0, group: groups[$0.program.nctId]) }
                            } label: {
                                Label(label.map { t("ios_families_row", ["label": $0, "count": members.count]) } ?? t("ios_families_unnamed", ["count": members.count]), systemImage: "square.stack.3d.up")
                            }
                        }
                    }
                    if items.count > shown { Button(t("browse_more", ["count": min(20, items.count - shown)])) { shown += 20 } }
                }
                Section { Banner(text: t("common_onlyTeam")) }
            }
        }
        .searchable(text: $f.query, prompt: t("browse_searchHint"))
        .onChange(of: f) { shown = 20 }
        .navigationTitle(t("browse_nav"))
    }
}

private struct BrowseRow: View {
    let item: BrowseItem
    let group: MatchGroup?
    var body: some View {
        NavigationLink { TrialView(id: item.program.nctId) } label: {
            VStack(alignment: .leading, spacing: 4) {
                HStack { if let g = group { GroupChip(group: g) }; ForEach(item.program.scope, id: \.self) { Text(key("values_\($0)", $0)).font(.caption) } }
                Text(item.program.title).font(.headline)
                Muted(item.program.nctId + " · " + t("browse_sites", ["count": item.recruitingSites]) + (item.nearestKm.map { " · " + t("common_km", ["km": formatNumber(Double($0))]) } ?? ""))
            }
            .accessibilityElement(children: .combine)
        }
    }
}
