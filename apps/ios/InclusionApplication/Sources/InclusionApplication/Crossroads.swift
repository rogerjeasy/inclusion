// Crossroads (mirror apps/web/src/application/crossroads): the paths the patient builds, the
// comparison table with cell IDs, the on-device narrative validator (fail closed to a template),
// the Keep-doors-open brief section and the saved scenarios. The JSON of a scenario and of the
// brief section is identical to the web's, so a brief shared from an iPhone opens in the web viewer.
import Foundation
import InclusionDomain

public let crossroadsMinPaths = 2
public let crossroadsMaxPaths = 4
public let crossroadsDefaultStopMonths = 6
public let crossroadsStopChoices = [3, 6, 12]
public let crossroadsMaxSaved = 10

/// A path as the patient built it. `label` is the drug name they typed or picked, if any.
public struct PathSpec: Sendable, Equatable, Hashable {
    public var kind: CrossroadsPathKind
    public var therapyClass: String?
    public var nctId: String?
    public var label: String?
    public init(kind: CrossroadsPathKind, therapyClass: String? = nil, nctId: String? = nil, label: String? = nil) {
        self.kind = kind
        self.therapyClass = therapyClass
        self.nctId = nctId
        self.label = label
    }
}

public struct CrossroadsScenario: Sendable, Equatable, Identifiable {
    public let id: String
    public let name: String
    public let savedAt: String
    public let stopAfterMonths: Int
    public let paths: [PathSpec]
    public init(id: String, name: String, savedAt: String, stopAfterMonths: Int, paths: [PathSpec]) {
        self.id = id
        self.name = name
        self.savedAt = savedAt
        self.stopAfterMonths = stopAfterMonths
        self.paths = paths
    }
}

public func pathLetter(_ i: Int) -> String { String(UnicodeScalar(UInt8(65 + i))) }

public func toEnginePaths(_ specs: [PathSpec]) -> [CrossroadsPath] {
    specs.prefix(crossroadsMaxPaths).enumerated().map {
        CrossroadsPath(id: pathLetter($0.offset), kind: $0.element.kind, therapyClass: $0.element.therapyClass, nctId: $0.element.nctId)
    }
}

public func isComplete(_ s: PathSpec) -> Bool {
    switch s.kind {
    case .watch: true
    case .therapy: !(s.therapyClass ?? "").isEmpty
    case .trial, .trialOnDate: !(s.nctId ?? "").isEmpty
    }
}

public func canCompare(_ specs: [PathSpec]) -> Bool {
    (crossroadsMinPaths...crossroadsMaxPaths).contains(specs.count) && specs.allSatisfy(isComplete)
}

/// The therapy a demo's synthetic story names at progression (demo only; the app never picks one).
public let demoTherapy: [String: (therapyClass: String, label: String)] = [
    "rosa": ("ADC_TOPO1", "Sacituzumab govitecan"),
    "daniel": ("PLATINUM", "Carboplatin"),
    "mei": ("ADC_TOPO1", "Trastuzumab deruxtecan"),
]

/// The other standard option each demo story weighs against it (the comparator arms of the trials
/// behind them, public NCI PDQ summaries): Mei, trastuzumab emtansine (DESTINY-Breast03,
/// NCT03529110); Rosa, eribulin, a chemotherapy of physician's choice (ASCENT, NCT02574455).
public let demoComparator: [String: (therapyClass: String, label: String)] = [
    "rosa": ("CHEMOTHERAPY", "Eribulin"),
    "mei": ("ADC_OTHER", "Trastuzumab emtansine"),
]

/// Starting paths: a therapy (class left to the patient outside a demo; a demo story adds its other
/// option), the top possible match, a calendar door, waiting. With a second therapy the calendar
/// door gives way so waiting stays in the table.
public func defaultPaths(_ results: ScreeningResults, _ calendar: [CalendarEntry], therapy: (therapyClass: String, label: String)?,
                         comparator: (therapyClass: String, label: String)? = nil) -> [PathSpec] {
    var out = [therapy.map { PathSpec(kind: .therapy, therapyClass: $0.therapyClass, label: $0.label) } ?? PathSpec(kind: .therapy)]
    if therapy != nil, let comparator { out.append(PathSpec(kind: .therapy, therapyClass: comparator.therapyClass, label: comparator.label)) }
    var byId: [String: TrialResult] = [:]
    for t in results.trials { byId[t.nctId] = t }
    let top = results.ranking.first { byId[$0]?.group == .possibleMatch } ?? results.ranking.first
    if let top { out.append(PathSpec(kind: .trial, nctId: top)) }
    if out.count < crossroadsMaxPaths - 1, let door = calendar.first(where: { $0.nctId != top }) {
        out.append(PathSpec(kind: .trialOnDate, nctId: door.nctId))
    }
    out.append(PathSpec(kind: .watch))
    return Array(out.prefix(crossroadsMaxPaths))
}

/// A standard treatment the patient already looked at (Door Check), to open Crossroads on.
public struct TherapySeed: Sendable, Equatable, Hashable {
    public let therapyClass: String
    public let label: String
}

/// Door Check's hand-off, checked like a vault read: a known drug type and a short label, or nil.
public func therapySeed(therapyClass: String?, label: String?) -> TherapySeed? {
    guard let therapyClass, (FactCatalog.def("prior_therapy_classes")?.domain ?? []).contains(therapyClass) else { return nil }
    let name = (label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return TherapySeed(therapyClass: therapyClass, label: name.isEmpty ? therapyClass : String(name.prefix(80)))
}

/// The starting paths with the patient's own treatment as path A (mirror withTherapy on the web):
/// a therapy path it would duplicate (same class, or none picked yet) gives way, and when that makes
/// one path too many, the last other therapy path gives way so the trial and waiting stay.
public func withTherapy(_ paths: [PathSpec], _ seed: TherapySeed) -> [PathSpec] {
    var out = [PathSpec(kind: .therapy, therapyClass: seed.therapyClass, label: seed.label)]
    out += paths.filter { $0.kind != .therapy || ($0.therapyClass != nil && $0.therapyClass != seed.therapyClass) }
    if out.count > crossroadsMaxPaths, let last = out.lastIndex(where: { $0.kind == .therapy }), last > 0 { out.remove(at: last) }
    return Array(out.prefix(crossroadsMaxPaths))
}

// MARK: - The comparison table

public enum CellRow: String, Sendable, CaseIterable {
    case open, closed, after, dates, start, stop, visits, trip, travel, distance, biopsy, placebo
}

public struct Cell: Sendable, Equatable {
    public let id: String
    public let row: CellRow
    public let value: String?
}

public struct DoorRef: Sendable, Equatable { public let nctId: String; public let title: String; public let spans: [String] }
public struct DatedDoor: Sendable, Equatable { public let nctId: String; public let title: String; public let date: String }

public struct PathColumn: Sendable, Equatable {
    public let letter: String
    public let kind: CrossroadsPathKind
    public let status: CrossroadsStatus
    public let label: String?
    public let therapyClass: String?
    public let nctId: String?
    public let trialTitle: String?
    public let outcome: CrossroadsOutcome
    public let closed: [DoorRef]
    public let stillOpen: [DoorRef]
    public let opened: [DoorRef]
    public let opensOn: [DatedDoor]
    public let burden: [BurdenItem]
    public let cells: [CellRow: Cell]
    public func cell(_ r: CellRow) -> Cell { cells[r] ?? Cell(id: "\(letter).\(r.rawValue)", row: r, value: nil) }
}

public struct ComparisonTable: Sendable, Equatable {
    public let now: String
    public let stopAfterMonths: Int
    public let openNow: Int
    public let columns: [PathColumn]
}

public func buildTable(_ result: CrossroadsResult, _ specs: [PathSpec], _ programs: [String: CriteriaProgram]) -> ComparisonTable {
    func title(_ id: String) -> String { programs[id]?.title ?? id }
    func ref(_ id: String, _ criteria: [String] = []) -> DoorRef {
        DoorRef(nctId: id, title: title(id), spans: (programs[id]?.hard ?? []).filter { criteria.contains($0.id) }.map(\.span))
    }
    let columns = result.paths.enumerated().map { i, o -> PathColumn in
        let spec = i < specs.count ? specs[i] : nil
        let own = o.nctId.flatMap { programs[$0] }
        let ok = o.status == .ok
        func cell(_ r: CellRow, _ v: String?) -> Cell { Cell(id: "\(o.pathId).\(r.rawValue)", row: r, value: v) }
        func burden(_ item: String) -> String? { own?.burden.first { $0.item == item }?.value }
        let label: String? = switch o.kind {
        case .therapy: spec?.label ?? o.therapyClass ?? spec?.therapyClass
        case .watch: nil
        case .trial, .trialOnDate: o.nctId
        }
        var cells: [CellRow: Cell] = [:]
        cells[.open] = cell(.open, String(o.openNow.count))
        cells[.closed] = cell(.closed, ok ? String(o.closed.count) : nil)
        cells[.after] = cell(.after, ok ? String(o.stillOpen.count + o.opened.count) : nil)
        cells[.dates] = cell(.dates, ok ? String(o.opensOn.count) : nil)
        cells[.start] = cell(.start, o.startDate)
        cells[.stop] = cell(.stop, o.stopDate)
        cells[.visits] = cell(.visits, o.travel?.visitsPerMonthTenths.map { "\($0 / 10).\($0 % 10)" })
        cells[.trip] = cell(.trip, o.travel.map { String($0.roundTripMinutes) })
        cells[.travel] = cell(.travel, o.travel?.monthlyMinutes.map { String($0) })
        cells[.distance] = cell(.distance, o.travel.map { String(Int(jsRoundUp($0.km))) })
        cells[.biopsy] = cell(.biopsy, burden("NEW_BIOPSY"))
        cells[.placebo] = cell(.placebo, burden("PLACEBO"))
        return PathColumn(
            letter: o.pathId, kind: o.kind, status: o.status, label: label, therapyClass: o.therapyClass, nctId: o.nctId,
            trialTitle: own?.title, outcome: o, closed: o.closed.map { ref($0.nctId, $0.criteria) }, stillOpen: o.stillOpen.map { ref($0) },
            opened: o.opened.map { ref($0.nctId) }, opensOn: o.opensOn.map { DatedDoor(nctId: $0.nctId, title: title($0.nctId), date: $0.date) },
            burden: own?.burden ?? [], cells: cells)
    }
    return ComparisonTable(now: result.now, stopAfterMonths: result.stopAfterMonths, openNow: result.openNow.count, columns: columns)
}

/// JS Math.round for the non-negative distances the table rounds.
func jsRoundUp(_ x: Double) -> Double {
    let f = x.rounded(.down)
    return x - f >= 0.5 ? f + 1 : f
}

public func cellIndex(_ t: ComparisonTable) -> [String: Cell] {
    var out: [String: Cell] = [:]
    for c in t.columns { for r in CellRow.allCases { let cell = c.cell(r); out[cell.id] = cell } }
    return out
}

// MARK: - The narrative (on the device only, fail closed)

public struct NarrativeSentence: Sendable, Equatable { public let text: String; public let cites: [String] }

public let maxNarrativeSentences = 6
private let maxSentence = 260

private let languageName = ["en": "English", "fr": "French", "es": "Spanish", "de": "German", "it": "Italian"]

private let rowMeaning: [CellRow: String] = [
    .open: "trials open today", .closed: "of those, trials that would close", .after: "trials still open if the path stops working",
    .dates: "trials that would open later on a date", .start: "start date", .stop: "date the path is assumed to stop working",
    .visits: "study visits per month", .trip: "travel minutes for each round trip to the study site",
    .travel: "travel minutes per month", .distance: "km to the nearest study site",
    .biopsy: "new biopsy", .placebo: "placebo",
]

private func pathName(_ c: PathColumn) -> String {
    switch c.kind {
    case .therapy: "standard therapy now (\(c.therapyClass ?? "unknown class"))"
    case .trial: "join trial \(c.nctId ?? "") now"
    case .trialOnDate: "trial \(c.nctId ?? "") from its calendar date"
    case .watch: "wait and watch"
    }
}

/// The prompt: the table's cells only, each with its ID. Nothing else about the patient.
public func narrativePrompt(_ t: ComparisonTable, language: String) -> String {
    var lines: [String] = []
    for c in t.columns where c.status == .ok {
        lines.append("Path \(c.letter): \(pathName(c))")
        for r in CellRow.allCases { let cell = c.cell(r); if let v = cell.value { lines.append("\(cell.id) (\(rowMeaning[r] ?? r.rawValue)): \(v)") } }
    }
    return ([
        "You describe a table that compares possible paths after a cancer scan, for a conversation",
        "with an oncologist. Use ONLY the cells below.",
        "Each path is assumed to stop working after \(t.stopAfterMonths) months.",
        "Rules:",
        "- Write 2 to 5 short, plain sentences (grade 6 reading level).",
        "- Write in \(languageName[language] ?? "English").",
        "- Every sentence must list in \"cites\" the IDs (like \"A.closed\") of the cells it uses.",
        "- Never recommend, rank or prefer a path. Never say better, best, should, or which to choose.",
        "- Never mention survival, response, how well a treatment works, or whether the reader can join a trial.",
        "- Only use numbers and dates that appear in the cited cells.",
        "",
        "CELLS",
    ] + lines + ["", "Return JSON: {\"sentences\":[{\"text\":\"...\",\"cites\":[\"A.closed\"]}]}"]).joined(separator: "\n")
}

/// Advice, ranking, prognosis or a verdict about the reader, in the five app languages: the web's
/// word lists, checked equal by the shared vectors (packages/conformance/crossroads).
public let crossroadsForbiddenWords = [
    "recommend\\w*|should|best|better|worse|prefer\\w*|ideal|optimal|choose|wisest",
    "survival|survive|efficacy|effective\\w*|response rate|cure\\w*|prognosis|life expectancy",
    "eligible|ineligible|qualif\\w+",
    "recommand\\w*|devriez|meilleur\\w*|pire|survie|efficacit\\w*|éligible",
    "recomiend\\w*|recomend\\w*|debería\\w*|mejor\\w*|peor|supervivencia|eficacia|elegible",
    "empfehl\\w*|sollten|besser\\w*|beste\\w*|schlechter\\w*|überleben\\w*|wirksam\\w*|geeignet",
    "raccomand\\w*|dovrebbe|miglior\\w*|peggior\\w*|sopravvivenza|efficacia|idone\\w*",
]

/// A word character in any script, with the edges spelled out as on the web and Android (where
/// `\b` and `\w` are ASCII-only), so all three drop the same sentences.
private let wordChar = "[\\p{L}\\p{N}_]"
private let forbidden = crossroadsForbiddenWords.map {
    "(?<!\(wordChar))(?:\($0.replacingOccurrences(of: "\\w", with: wordChar)))(?!\(wordChar))"
}

private func matches(_ s: String, _ pattern: String) -> [String] {
    guard let re = try? NSRegularExpression(pattern: pattern) else { return [] }
    let ns = s as NSString
    return re.matches(in: s, range: NSRange(location: 0, length: ns.length)).map { ns.substring(with: $0.range) }
}

private let numberPattern = "\\d+(?:[.,]\\d+)?"

/// The same check for a reply that arrives as text, bare or in a ```json fence (as on the web);
/// anything that is not the expected JSON keeps nothing.
public func validateNarrative(text reply: String, _ t: ComparisonTable) -> [NarrativeSentence] {
    var s = reply.trimmingCharacters(in: .whitespacesAndNewlines)
    if s.hasPrefix("```"), s.hasSuffix("```"), s.count >= 6 {
        s = String(s.dropFirst(3).dropLast(3))
        if s.hasPrefix("json") { s = String(s.dropFirst(4)) }
        s = s.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    guard let v = try? JSONValue.parse(s) else { return [] }
    return validateNarrative(v, t)
}

/// Keeps only sentences that cite real cells and quote nothing else; [] when nothing survives.
public func validateNarrative(_ reply: JSONValue, _ t: ComparisonTable) -> [NarrativeSentence] {
    guard let list = reply["sentences"]?.arrayValue else { return [] }
    let cells = cellIndex(t)
    var out: [NarrativeSentence] = []
    for raw in list {
        if out.count == maxNarrativeSentences { break }
        guard let text = raw["text"]?.stringValue, let cites = raw["cites"]?.arrayValue else { continue }
        let sentence = text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        guard !sentence.isEmpty, sentence.count <= maxSentence else { continue }
        let raws = cites.compactMap(\.stringValue)
        guard raws.count == cites.count else { continue }
        var ids: [String] = []
        for id in raws.map({ $0.trimmingCharacters(in: .whitespaces) }) where !ids.contains(id) { ids.append(id) }
        guard !ids.isEmpty else { continue }
        let cited = ids.compactMap { cells[$0] }
        guard cited.count == ids.count, cited.allSatisfy({ $0.value != nil }) else { continue }
        if forbidden.contains(where: { sentence.range(of: $0, options: [.regularExpression, .caseInsensitive]) != nil }) { continue }
        var allowed: Set<String> = [String(t.stopAfterMonths)]
        for c in cited {
            guard let v = c.value else { continue }
            allowed.insert(v)
            for n in matches(v, numberPattern) {
                allowed.insert(n)
                if let d = Double(n) { allowed.insert(d == d.rounded(.towardZero) ? String(Int(d)) : String(d)) }
            }
        }
        let stripped = sentence.replacingOccurrences(of: "\\b[A-D]\\.[a-z]+\\b", with: "", options: .regularExpression)
        if matches(stripped, numberPattern).contains(where: { !allowed.contains($0) && !allowed.contains($0.replacingOccurrences(of: ",", with: ".")) }) { continue }
        out.append(NarrativeSentence(text: sentence, cites: ids))
    }
    return out
}

/// One template sentence: a catalog key, its parameters and the cells it is built from.
public struct TemplateSentence: Sendable, Equatable {
    public let key: String
    public let letter: String
    public let params: [String: Int]
    public let cites: [String]
}

public func templateSentences(_ t: ComparisonTable) -> [TemplateSentence] {
    var out: [TemplateSentence] = []
    for c in t.columns where c.status == .ok {
        func n(_ r: CellRow) -> Int { Int(c.cell(r).value ?? "") ?? 0 }
        let open = n(.open), closed = n(.closed), after = n(.after), dates = n(.dates)
        if c.kind == .watch && closed == 0 {
            out.append(TemplateSentence(key: "crossroads_tplWatch", letter: c.letter, params: ["open": open, "after": after, "months": t.stopAfterMonths], cites: [c.cell(.open).id, c.cell(.after).id]))
        } else {
            out.append(TemplateSentence(key: "crossroads_tplCloses", letter: c.letter, params: ["closed": closed, "open": open], cites: [c.cell(.closed).id, c.cell(.open).id]))
            out.append(TemplateSentence(key: "crossroads_tplKeeps", letter: c.letter, params: ["after": after, "months": t.stopAfterMonths], cites: [c.cell(.after).id]))
        }
        if dates > 0 { out.append(TemplateSentence(key: "crossroads_tplDates", letter: c.letter, params: ["dates": dates], cites: [c.cell(.dates).id])) }
        if let m = c.cell(.travel).value.flatMap({ Int($0) }) {
            out.append(TemplateSentence(key: "crossroads_tplTravel", letter: c.letter, params: ["minutes": m], cites: [c.cell(.travel).id]))
        }
    }
    return out
}

// MARK: - The Keep-doors-open brief section (same JSON as the web)

private func optional(_ s: String?) -> JSONValue { s.map(JSONValue.string) ?? .null }

public func keepDoorsOpen(_ t: ComparisonTable, createdAt: String) -> JSONValue {
    .object([
        "createdAt": .string(createdAt),
        "stopAfterMonths": .number(Double(t.stopAfterMonths)),
        "openNow": .number(Double(t.openNow)),
        "paths": .array(t.columns.filter { $0.status == .ok }.map { c in
            .object([
                "letter": .string(c.letter), "kind": .string(c.kind.rawValue), "label": optional(c.label),
                "therapyClass": optional(c.therapyClass), "nctId": optional(c.nctId), "startDate": optional(c.outcome.startDate),
                "stopDate": optional(c.outcome.stopDate), "openNow": .number(Double(c.outcome.openNow.count)),
                "closed": .array(c.closed.prefix(20).map { .object(["nctId": .string($0.nctId), "spans": .array($0.spans.prefix(3).map(JSONValue.string))]) }),
                "stillOpen": .array(c.stillOpen.prefix(20).map { .string($0.nctId) }),
                "opened": .array(c.opened.prefix(20).map { .string($0.nctId) }),
                "opensOn": .array(c.opensOn.prefix(20).map { .object(["nctId": .string($0.nctId), "date": .string($0.date)]) }),
                "km": c.outcome.travel.map { .number(jsRoundUp($0.km)) } ?? .null,
                "monthlyMinutes": c.outcome.travel?.monthlyMinutes.map { .number(Double($0)) } ?? .null,
            ])
        }),
    ])
}

// MARK: - Saved scenarios (the vault copy; trusts nothing it reads back)

private func parseSpec(_ raw: JSONValue) -> PathSpec? {
    guard let k = raw["kind"]?.stringValue, let kind = CrossroadsPathKind(rawValue: k) else { return nil }
    let classes = FactCatalog.def("prior_therapy_classes")?.domain ?? []
    let cls = raw["therapyClass"]?.stringValue.flatMap { classes.contains($0) ? $0 : nil }
    let nct = raw["nctId"]?.stringValue.flatMap { (try? #/^NCT\d{8}$/#.wholeMatch(in: $0)) != nil ? $0 : nil }
    let label = raw["label"]?.stringValue.map { String($0.prefix(80)) }
    return PathSpec(
        kind: kind, therapyClass: kind == .watch ? nil : cls, nctId: kind == .trial || kind == .trialOnDate ? nct : nil,
        label: kind == .therapy ? label : nil)
}

public func parseScenarios(_ raw: JSONValue?) -> [CrossroadsScenario] {
    Array((raw?.arrayValue ?? []).compactMap { o -> CrossroadsScenario? in
        guard let id = o["id"]?.stringValue, let savedAt = o["savedAt"]?.stringValue, let list = o["paths"]?.arrayValue else { return nil }
        let paths = Array(list.compactMap(parseSpec).prefix(crossroadsMaxPaths))
        guard paths.count >= crossroadsMinPaths else { return nil }
        let months: Double = if case .number(let n)? = o["stopAfterMonths"] { n } else { Double(crossroadsDefaultStopMonths) }
        return CrossroadsScenario(id: String(id.prefix(64)), name: String((o["name"]?.stringValue ?? "").prefix(80)), savedAt: savedAt,
                                  stopAfterMonths: stopMonths(months), paths: paths)
    }.prefix(crossroadsMaxSaved))
}

public func scenarioJSON(_ s: CrossroadsScenario) -> JSONValue {
    .object([
        "id": .string(s.id), "name": .string(s.name), "savedAt": .string(s.savedAt), "stopAfterMonths": .number(Double(s.stopAfterMonths)),
        "paths": .array(s.paths.map { p in
            var o: [String: JSONValue] = ["kind": .string(p.kind.rawValue)]
            if let v = p.therapyClass { o["therapyClass"] = .string(v) }
            if let v = p.nctId { o["nctId"] = .string(v) }
            if let v = p.label { o["label"] = .string(v) }
            return .object(o)
        }),
    ])
}

/// Newest first; saving again with the same id replaces the old copy.
public func saveScenario(_ list: [CrossroadsScenario], _ s: CrossroadsScenario) -> [CrossroadsScenario] {
    Array(([s] + list.filter { $0.id != s.id }).prefix(crossroadsMaxSaved))
}
