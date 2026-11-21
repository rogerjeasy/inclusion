// Results Before the Call (RBC-02 to RBC-05), a port of apps/web/src/records/results: coded lab
// values and narrative reports out of FHIR resources, the verbatim narrative reading, the photo
// validator and the report glossary. On the device only; checked against
// packages/conformance/results/results.json.
import Foundation
import InclusionDomain

private extension JSONValue {
    func a(_ k: String) -> [JSONValue] { self[k]?.arrayValue ?? [] }
    func s(_ k: String) -> String? { self[k]?.stringValue }
    var type: String { s("resourceType") ?? "" }
}

private func date10(_ s: String?) -> String? {
    guard let s, Rx(#"^\d{4}-\d{2}-\d{2}"#, caseInsensitive: false).test(s) else { return nil }
    return String(s.prefix(10))
}

private func loincCodes(_ cc: JSONValue?) -> [String] {
    (cc?.a("coding") ?? []).compactMap { c in
        guard let sys = c.s("system"), Rx("loinc").test(sys), let code = c.s("code"), !code.isEmpty else { return nil }
        return code
    }
}

private func textOf(_ cc: JSONValue?) -> String {
    cc?.s("text") ?? cc?.a("coding").lazy.compactMap { $0.s("display") }.first ?? ""
}

private func refOf(_ r: JSONValue) -> String? { r.s("id").map { "\(r.type)/\($0)" } }

/// One coded lab value (LOINC from the public table only), or nil.
public func labOf(_ o: JSONValue) -> LabValue? {
    let status = o.s("status")
    if status == "entered-in-error" || status == "cancelled" { return nil }
    guard let test = testForLoinc(loincCodes(o["code"])), let q = o["valueQuantity"],
          let value = q["value"]?.finiteNumber,
          let date = date10(o.s("effectiveDateTime")) ?? date10(o["effectivePeriod"]?.s("start")) ?? date10(o.s("issued"))
    else { return nil }
    let range = o.a("referenceRange").first
    return LabValue(
        code: test.id, value: value, unit: q.s("unit") ?? q.s("code") ?? "", date: date,
        low: range?["low"]?["value"]?.finiteNumber, high: range?["high"]?["value"]?.finiteNumber, ref: refOf(o))
}

/// The report kind and its public test id, from its LOINC code first, then its title.
public func reportKindOf(_ title: String, _ codes: [String]) -> (kind: ReportKind, code: String)? {
    for t in publicTests where t.category == .imaging || t.category == .pathology {
        if t.loinc.contains(where: codes.contains) { return (t.category == .imaging ? .imaging : .pathology, t.id) }
    }
    if Rx("patholog|biopsy|surgical specimen|cytology").test(title) { return (.pathology, "pathology") }
    if Rx(#"\b(ct|mri|pet|x-ray|imaging|radiology|scan|mammogra\w*|ultrasound)\b"#).test(title) {
        let code = Rx(#"\bmri\b"#).test(title) ? "mri" : Rx(#"\bpet\b"#).test(title) ? "pet" : "ct"
        return (.imaging, code)
    }
    return nil
}

private func attachmentText(_ list: [JSONValue]) -> String {
    var parts: [String] = []
    for a in list {
        guard let data = a.s("data") else { continue }
        let type = a.s("contentType")
        if let type, !Rx("^text/").test(type) { continue }
        guard let bytes = Data(base64Encoded: data, options: .ignoreUnknownCharacters),
              let raw = String(data: bytes, encoding: .utf8) else { continue }
        parts.append(Rx("html").test(type ?? "") ? Rx("<[^>]+>").replace(raw, with: " ") : raw)
    }
    return parts.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
}

/// One narrative report (radiology or pathology), or nil.
public func reportOf(_ r: JSONValue) -> NarrativeReport? {
    let status = r.s("status")
    let isDoc = r.type == "DocumentReference"
    if status == "entered-in-error" || (!isDoc && status == "cancelled") { return nil }
    let cc = isDoc ? r["type"] : r["code"]
    var title = textOf(cc)
    if title.isEmpty && isDoc { title = r.s("description") ?? "" }
    title = title.trimmingCharacters(in: .whitespacesAndNewlines)
    guard let kind = reportKindOf(title, loincCodes(cc)) else { return nil }
    let date = isDoc
        ? (date10(r.s("date")) ?? date10(r["context"]?["period"]?.s("start")))
        : (date10(r.s("effectiveDateTime")) ?? date10(r.s("issued")))
    guard let date else { return nil }
    let body = isDoc
        ? attachmentText(r.a("content").compactMap { $0["attachment"] })
        : [attachmentText(r.a("presentedForm")), r.s("conclusion") ?? ""].filter { !$0.isEmpty }.joined(separator: "\n")
    if body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return nil }
    return NarrativeReport(kind: kind.kind, code: kind.code, title: title, date: date, text: body, ref: refOf(r))
}

/// Every coded lab value and narrative report in the resources, in their order.
public func resultsOf(_ resources: [JSONValue]) -> (labs: [LabValue], reports: [NarrativeReport]) {
    var labs: [LabValue] = []
    var reports: [NarrativeReport] = []
    for r in resources {
        if r.type == "Observation", let l = labOf(r) { labs.append(l) }
        if r.type == "DiagnosticReport" || r.type == "DocumentReference", let n = reportOf(r) { reports.append(n) }
    }
    return (labs, reports)
}

// MARK: - Narrative reading

public struct NarrativeReading: Sendable, Equatable, Codable {
    public enum Method: String, Sendable, Codable { case rules = "RULES", deviceModel = "DEVICE_MODEL", none = "NONE" }
    public let impression: [String]
    public let comparison: [String]
    public let changes: [String]
    public let method: Method
    public let dropped: Int

    public init(impression: [String], comparison: [String], changes: [String], method: Method, dropped: Int) {
        self.impression = impression
        self.comparison = comparison
        self.changes = changes
        self.method = method
        self.dropped = dropped
    }

    public static let empty = NarrativeReading(impression: [], comparison: [], changes: [], method: .none, dropped: 0)
}

private let header = try! NSRegularExpression(
    pattern: #"(?:^|\n)[ \t]*(impression|conclusions?|diagnosis|final diagnosis|comparison|findings|comment)s?[ \t]*:"#,
    options: [.caseInsensitive])

private enum Section { case impression, comparison, findings, comment }

private func sectionOf(_ h: String) -> Section {
    let k = h.lowercased()
    if k.hasPrefix("comparison") { return .comparison }
    if k.hasPrefix("finding") { return .findings }
    if k.hasPrefix("comment") { return .comment }
    return .impression
}

private func sectionsOf(_ text: String) -> [(section: Section, body: String)] {
    let ns = text as NSString
    let marks = header.matches(in: text, range: NSRange(location: 0, length: ns.length))
    return marks.enumerated().map { i, m in
        let start = m.range.location + m.range.length
        let end = i + 1 < marks.count ? marks[i + 1].range.location : ns.length
        return (sectionOf(ns.substring(with: m.range(at: 1))), ns.substring(with: NSRange(location: start, length: end - start)))
    }
}

private let sentenceBreak = try! NSRegularExpression(pattern: #"(?<=[.!?])\s+(?=[A-Z0-9(])"#)
private let listMark = try! NSRegularExpression(pattern: #"^\s*(?:\d{1,2}[.)]|[-•*])\s+"#)

private func split(_ s: String, _ re: NSRegularExpression) -> [String] {
    let ns = s as NSString
    var out: [String] = []
    var at = 0
    for m in re.matches(in: s, range: NSRange(location: 0, length: ns.length)) {
        out.append(ns.substring(with: NSRange(location: at, length: m.range.location - at)))
        at = m.range.location + m.range.length
    }
    out.append(ns.substring(from: at))
    return out
}

/// Sentences of a section, each a verbatim span of it (list numbers left off).
public func sentencesOf(_ body: String) -> [String] {
    split(body, try! NSRegularExpression(pattern: "\n+"))
        .flatMap { split($0, sentenceBreak) }
        .map { s in
            listMark.stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        .filter { $0.utf16.count >= 3 }
}

/// Words that state a change against an earlier study. Plain detection, no judgement.
let changeWords = Rx(
    #"\b(new|newly|increas\w*|decreas\w*|enlarg\w*|larger|smaller|grow\w*|shrink\w*|shrunk|stable|unchanged|resolv\w*|interval|previously|prior|no longer|progress\w*|improv\w*|differs?|now)\b"#)

private func unique(_ xs: [String]) -> [String] {
    var seen = Set<String>()
    return xs.filter { seen.insert($0).inserted }
}

/// Reads the report's own sections. Deterministic: the same report always gives the same reading.
public func readNarrativeRules(_ text: String) -> NarrativeReading {
    let sections = sectionsOf(text)
    let of: (Section) -> [String] = { s in sections.filter { $0.section == s }.flatMap { sentencesOf($0.body) } }
    let impression = of(.impression)
    let comparison = of(.comparison)
    if impression.isEmpty && comparison.isEmpty { return .empty }
    let changes = ((impression.isEmpty ? of(.findings) : impression) + of(.comment)).filter { changeWords.test($0) }
    return NarrativeReading(impression: impression, comparison: comparison, changes: unique(changes), method: .rules, dropped: 0)
}

private let maxReportChars = 6000

public func narrativeSchema() -> JSONValue {
    let list: JSONValue = ["type": "array", "items": ["type": "string"], "maxItems": 12]
    return ["type": "object", "properties": ["impression": list, "comparison": list], "required": ["impression", "comparison"]]
}

/// The on-device prompt. The report text is the only private input; the model only copies.
public func narrativePrompt(_ text: String) -> String {
    [
        "You read one radiology or pathology report. Copy sentences from it. Do not change any word.",
        "Copy into \"impression\" the sentences that give the report\u{2019}s impression, conclusion or diagnosis.",
        "Copy into \"comparison\" the sentences that compare with an earlier study or say what changed.",
        "Do not explain, summarize or add anything. If there is none, return an empty list.",
        "",
        "REPORT",
        String(text.prefix(maxReportChars)),
        "",
        "Return JSON: {\"impression\":[\"...\"],\"comparison\":[\"...\"]}.",
    ].joined(separator: "\n")
}

/// Keeps only sentences found word for word in the text (whitespace and case aside). With no text to
/// check against, every sentence is dropped: a sentence that cannot be checked is not shown.
public func quoteChecked(_ sentences: [String], _ text: String?) -> (kept: [String], dropped: Int) {
    let hay = text.map(squash)
    var kept: [String] = []
    var dropped = 0
    for raw in sentences {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines) as NSString
        let s = trimmed.length > 400 ? trimmed.substring(to: 400) : trimmed as String
        if let hay, (s as NSString).length >= 8, hay.contains(squash(s)) {
            if !kept.contains(s) { kept.append(s) }
        } else {
            dropped += 1
        }
    }
    return (kept, dropped)
}

private func stringList(_ v: JSONValue?) -> [String] { Array((v?.arrayValue ?? []).compactMap(\.stringValue).prefix(12)) }

/// Validates the on-device model's reply against the report text.
public func validateNarrative(_ reply: String, _ text: String?) -> NarrativeReading {
    guard let p = RecordsJSON.parse(unfence(reply)), p.objectValue != nil else { return .empty }
    let imp = quoteChecked(stringList(p["impression"]), text)
    let comp = quoteChecked(stringList(p["comparison"]), text)
    let all = imp.kept + comp.kept
    return NarrativeReading(
        impression: imp.kept, comparison: comp.kept, changes: unique(all.filter { changeWords.test($0) }),
        method: all.isEmpty ? .none : .deviceModel, dropped: imp.dropped + comp.dropped)
}

// MARK: - Report words (glossary)

/// Report words added to the trial glossary (resultsGlossary_terms_* in the string catalog).
public let reportTerms: [(id: String, patterns: [String])] = [
    ("nodule", [#"\bnodules?\b"#]),
    ("lesion", [#"\blesions?\b"#]),
    ("mass", [#"\bmass(?:es)?\b"#]),
    ("lymphNode", [#"\blymph nodes?\b"#, #"\blymphadenopathy\b"#]),
    ("effusion", [#"\beffusions?\b"#]),
    ("sclerotic", [#"\bsclerotic\b"#, #"\bblastic\b"#]),
    ("lytic", [#"\blytic\b"#]),
    ("enhancing", [#"\benhanc(?:ing|ement)\b"#]),
    ("opacity", [#"\bopacit(?:y|ies)\b"#, #"\bground[- ]glass\b"#]),
    ("characterize", [#"\bcharacteri[sz]e\b"#]),
    ("impression", [#"\bimpression\b"#]),
    ("comparison", [#"\bcomparison\b"#]),
    ("intracranial", [#"\bintracranial\b"#]),
    ("lobe", [#"\b(?:upper|middle|lower) lobe\b"#]),
]

public enum TermRef: Sendable, Equatable, Hashable {
    case glossary(String)
    case report(String)
}

public struct TermSegment: Sendable, Equatable {
    public let text: String
    public let term: TermRef?
    public init(text: String, term: TermRef? = nil) {
        self.text = text
        self.term = term
    }
}

/// The trial glossary plus report words, split the way the web's reportSegments does.
public struct ReportGlossary: @unchecked Sendable {
    private let terms: [(ref: TermRef, patterns: [NSRegularExpression])]

    public init(glossary: Glossary?) {
        var out: [(TermRef, [NSRegularExpression])] = []
        for (id, patterns) in glossary?.entries ?? [] { out.append((.glossary(id), patterns)) }
        for (id, ps) in reportTerms {
            out.append((.report(id), ps.map { try! NSRegularExpression(pattern: $0, options: [.caseInsensitive]) }))
        }
        terms = out
    }

    public func segments(_ text: String) -> [TermSegment] {
        if text.isEmpty { return [] }
        let ns = text as NSString
        var hits: [(start: Int, end: Int, ref: TermRef)] = []
        for (ref, patterns) in terms {
            for re in patterns {
                for m in re.matches(in: text, range: NSRange(location: 0, length: ns.length)) where m.range.length > 0 {
                    hits.append((m.range.location, m.range.location + m.range.length, ref))
                }
            }
        }
        // JavaScript's sort is stable: equal hits keep their (term, pattern) order.
        let sorted = hits.enumerated().sorted { a, b in
            if a.element.start != b.element.start { return a.element.start < b.element.start }
            if a.element.end != b.element.end { return a.element.end > b.element.end }
            return a.offset < b.offset
        }.map(\.element)
        var seen = Set<TermRef>()
        var out: [TermSegment] = []
        var at = 0
        for h in sorted {
            if h.start < at || seen.contains(h.ref) { continue }
            if h.start > at { out.append(TermSegment(text: ns.substring(with: NSRange(location: at, length: h.start - at)))) }
            out.append(TermSegment(text: ns.substring(with: NSRange(location: h.start, length: h.end - h.start)), term: h.ref))
            seen.insert(h.ref)
            at = h.end
        }
        if at < ns.length { out.append(TermSegment(text: ns.substring(from: at))) }
        return out
    }
}

// MARK: - Photo of a paper report

/// English names as printed on lab reports → public test id. First match wins.
let printedNames: [(Rx, String)] = [
    (Rx(#"absolute neutrophil|\bANC\b|neutrophils?,? (?:abs|absolute)"#), "anc"),
    (Rx(#"platelet|\bPLT\b"#), "platelets"),
    (Rx(#"ha?emoglobin|\bHGB\b|\bHb\b"#), "hemoglobin"),
    (Rx(#"white blood cell|\bWBC\b|leukocyte"#), "wbc"),
    (Rx(#"creatinine clearance|\bCrCl\b"#), "creatinine_clearance"),
    (Rx(#"\beGFR\b|glomerular filtration"#), "egfr_kidney"),
    (Rx("creatinine"), "creatinine"),
    (Rx("bilirubin"), "bilirubin"),
    (Rx(#"\bAST\b|aspartate"#), "ast"),
    (Rx(#"\bALT\b|alanine"#), "alt"),
    (Rx(#"ejection fraction|\bLVEF\b"#), "lvef"),
    (Rx(#"\bCEA\b|carcinoembryonic"#), "cea"),
    (Rx(#"\bCA ?15-3\b"#), "ca153"),
    (Rx(#"\bCA ?27[.-]29\b"#), "ca2729"),
]

public struct PhotoReading: Sendable, Equatable {
    public let resources: [JSONValue]
    public let labs: Int
    public let sentences: Int
    public let dropped: Int
}

private func photoNumber(_ x: JSONValue?) -> Double? {
    switch x {
    case .number(let n)? where n.isFinite: return n
    case .string(let s)?:
        let t = s.replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? 0 : Double(t)
    default: return nil
    }
}

private func jsString(_ x: Double) -> String {
    if x == x.rounded(), abs(x) < 1e15 { return String(Int64(x)) }
    return "\(x)"
}

/// Validates the device model's copy of a photographed report (see the web's validatePhoto).
public func validatePhoto(_ reply: String, words: String?, today: String, id: String) -> PhotoReading {
    let none = PhotoReading(resources: [], labs: 0, sentences: 0, dropped: 0)
    guard let p = RecordsJSON.parse(unfence(reply)), p.objectValue != nil else { return none }
    let dateIn = p["date"]?.stringValue ?? ""
    let date = Rx(#"^\d{4}-\d{2}-\d{2}$"#).test(dateIn) && compareText(dateIn, today) <= 0 ? dateIn : today
    let title = String((p["title"]?.stringValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(120))
    let hay = words.map(squash)
    var resources: [JSONValue] = []
    var dropped = 0
    for (i, raw) in (p["labs"]?.arrayValue ?? []).prefix(30).enumerated() {
        let name = raw["name"]?.stringValue ?? ""
        let code = printedNames.first { $0.0.test(name) }?.1
        let value = photoNumber(raw["value"])
        let printed = hay == nil || (value.map { hay!.contains(jsString($0)) } ?? false)
        guard let code, let test = publicTest(code), let value, printed else {
            dropped += 1
            continue
        }
        let unit = String((raw["unit"]?.stringValue ?? "").prefix(20))
        let low = photoNumber(raw["low"]), high = photoNumber(raw["high"])
        var obs: [String: JSONValue] = [
            "resourceType": "Observation", "id": .string("\(id)-lab-\(i + 1)"), "status": "final",
            "code": ["coding": [["system": "http://loinc.org", "code": .string(test.loinc.first ?? ""), "display": .string(name)]], "text": .string(name)],
            "effectiveDateTime": .string(date), "valueQuantity": ["value": .number(value), "unit": .string(unit)],
        ]
        if low != nil || high != nil {
            var r: [String: JSONValue] = [:]
            if let low { r["low"] = ["value": .number(low), "unit": .string(unit)] }
            if let high { r["high"] = ["value": .number(high), "unit": .string(unit)] }
            obs["referenceRange"] = [.object(r)]
        }
        resources.append(.object(obs))
    }
    let imp = quoteChecked(stringList(p["impression"]), words)
    let comp = quoteChecked(stringList(p["comparison"]), words)
    dropped += imp.dropped + comp.dropped
    let kept = imp.kept.count + comp.kept.count
    if kept > 0 {
        var lines: [String] = []
        if !comp.kept.isEmpty { lines.append("COMPARISON: \(comp.kept.joined(separator: " "))") }
        if !imp.kept.isEmpty { lines.append("IMPRESSION: \(imp.kept.joined(separator: " "))") }
        resources.append([
            "resourceType": "DocumentReference", "id": .string("\(id)-report"), "status": "current",
            "type": ["text": .string(title.isEmpty ? "Imaging report" : title)], "date": .string("\(date)T12:00:00Z"),
            "content": [["attachment": ["contentType": "text/plain", "data": .string(Data(lines.joined(separator: "\n").utf8).base64EncodedString())]]],
        ])
    }
    return PhotoReading(resources: resources, labs: resources.count - (kept > 0 ? 1 : 0), sentences: kept, dropped: dropped)
}

public func narrativePhotoPrompt() -> String {
    [
        "This is a photo of one page of a medical report. Copy what is printed. Do not change any word.",
        "If it lists lab tests, copy each into \"labs\" with its name, number, unit and reference range as printed.",
        "If it is a radiology or pathology report, copy its impression sentences into \"impression\"",
        "and the sentences that compare with an earlier study into \"comparison\".",
        "Do not explain or guess.",
        "Return JSON: {\"title\":\"...\",\"date\":\"YYYY-MM-DD\",\"labs\":[{\"name\":\"...\",\"value\":0,\"unit\":\"...\",\"low\":0,\"high\":0}],\"impression\":[],\"comparison\":[]}.",
    ].joined(separator: "\n")
}
