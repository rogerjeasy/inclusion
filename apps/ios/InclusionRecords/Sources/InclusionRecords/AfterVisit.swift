// After-Visit Summary reader (mirror apps/web/src/records/afterVisit.ts; Visit Loop). Read on the
// device only, in three fact groups: answers to open unknowns, new or planned medicines (classes from
// the shared RxNorm table), planned procedures and the next visit. The rules run first; the model
// only adds what they missed. Every value keeps a verbatim, checked quote, and nothing is saved before
// the patient confirms it. Checked by packages/conformance/visits/after-visit-rules.json.
import Foundation
import InclusionDomain

public enum MedStatus: String, Sendable, CaseIterable { case PLANNED, NEW, CURRENT, STOPPED }

public let PROCEDURE_KINDS = ["ECHO", "CT", "MRI", "PET", "BONE_SCAN", "BIOPSY", "SURGERY", "RADIATION", "BLOOD_TEST", "OTHER"]

public struct AvsAnswer: Sendable, Equatable {
    public let candidate: Candidate
    public let open: Bool
    public let checked: Bool
}

public struct AvsMedication: Sendable, Equatable {
    public let drug: String
    public let therapyClass: String
    public let status: MedStatus
    public let quote: String
    public let fromModel: Bool
    public let checked: Bool
    public let startOn: String?
}

public struct AvsProcedure: Sendable, Equatable {
    public let kind: String
    public let quote: String
    public let fromModel: Bool
    public let checked: Bool
}

public struct AvsNextVisit: Sendable, Equatable {
    public let date: String
    public let quote: String
    public let fromModel: Bool
    public let checked: Bool
}

public struct AvsReading: Sendable, Equatable {
    public var answers: [AvsAnswer] = []
    public var medications: [AvsMedication] = []
    public var procedures: [AvsProcedure] = []
    public var nextVisit: AvsNextVisit?
    public init(answers: [AvsAnswer] = [], medications: [AvsMedication] = [], procedures: [AvsProcedure] = [], nextVisit: AvsNextVisit? = nil) {
        self.answers = answers; self.medications = medications; self.procedures = procedures; self.nextVisit = nextVisit
    }
    public var isEmpty: Bool { answers.isEmpty && medications.isEmpty && procedures.isEmpty && nextVisit == nil }
    public var count: Int { answers.count + medications.count + procedures.count + (nextVisit == nil ? 0 : 1) }
}

public let MAX_AVS_CHARS = 8000

private func isIsoDate(_ s: String) -> Bool {
    guard Rx("^\\d{4}-\\d{2}-\\d{2}$").test(s), let d = parseIsoDate(s) else { return false }
    return formatIsoDate(d) == s
}

/// "2026-10-28", "2026-10" (→ the 1st) or "12/3/2026" (US order) → an ISO date, or nil.
public func parseLooseDate(_ s: String) -> String? {
    if let m = Rx("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b").first(s) {
        let iso = "\(m.g(1) ?? "")-\(m.g(2) ?? "")-\(m.g(3) ?? "")"
        return isIsoDate(iso) ? iso : nil
    }
    if let m = Rx("\\b(\\d{1,2})/(\\d{1,2})/(\\d{4})\\b").first(s) {
        let pad = { (x: String?) in String(repeating: "0", count: max(0, 2 - (x ?? "").count)) + (x ?? "") }
        let iso = "\(m.g(3) ?? "")-\(pad(m.g(1)))-\(pad(m.g(2)))"
        return isIsoDate(iso) ? iso : nil
    }
    if let m = Rx("\\b(\\d{4})-(\\d{2})\\b").first(s) {
        let iso = "\(m.g(1) ?? "")-\(m.g(2) ?? "")-01"
        return isIsoDate(iso) ? iso : nil
    }
    return nil
}

private func clauses(_ text: String) -> [String] {
    // Split at new lines, ";" and a sentence end (a period before a space or the end).
    var out: [String] = []
    var current = ""
    let chars = Array(text)
    for (i, c) in chars.enumerated() {
        if c == "\n" || c == ";" || (c == "." && (i + 1 == chars.count || chars[i + 1].isWhitespace)) {
            out.append(current); current = ""
        } else { current.append(c) }
    }
    out.append(current)
    return out.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
}

private let STOP_WORDS = Rx("\\b(?:stop|stopped|stopping|discontinue[sd]?|discontinuing|hold|held)\\b")
private let NEW_WORDS = Rx("\\b(?:started|began|initiated|prescribed)\\b")
private let PLAN_WORDS = Rx("\\b(?:plan|planned|planning|start|starting|will start|to start|begin|beginning|initiate|switch(?:ing)? to|recommend(?:ed)?)\\b")

public func medStatus(_ clause: String) -> MedStatus {
    if STOP_WORDS.test(clause) { return .STOPPED }
    if NEW_WORDS.test(clause) { return .NEW }
    if PLAN_WORDS.test(clause) { return .PLANNED }
    return .CURRENT
}

private func esc(_ s: String) -> String { NSRegularExpression.escapedPattern(for: s) }

private func namesIn(_ d: DrugEntry, _ clause: String) -> [String] {
    ([d.name] + d.aliases).filter { Rx("(^|[^a-z0-9])\(esc($0))([^a-z0-9]|$)", caseInsensitive: false).test(clause.lowercased()) }
}

private func drugsIn(_ clause: String, _ drugs: DrugTable) -> [DrugEntry] {
    var out: [DrugEntry] = []
    var rest = clause.lowercased()
    for _ in 0..<3 {
        guard let d = drugs.find(rest), !out.contains(d) else { break }
        out.append(d)
        for n in namesIn(d, rest) { rest = rest.components(separatedBy: n).joined(separator: " ") }
    }
    return out
}

private let PROCEDURE_PATTERNS: [(String, Rx)] = [
    ("ECHO", Rx("\\b(?:echo(?:cardiogram)?|MUGA)\\b")),
    ("PET", Rx("\\bPET\\b", caseInsensitive: false)),
    ("BONE_SCAN", Rx("\\bbone scan\\b")),
    ("MRI", Rx("\\bMRI\\b", caseInsensitive: false)),
    ("CT", Rx("\\bCT\\b|\\bCAT scan\\b", caseInsensitive: false)),
    ("BIOPSY", Rx("\\bbiops(?:y|ies)\\b")),
    ("SURGERY", Rx("\\b(?:surgery|resection|mastectomy|lumpectomy|port placement)\\b")),
    ("RADIATION", Rx("\\b(?:radiation|radiotherapy|SBRT|SRS)\\b")),
    ("BLOOD_TEST", Rx("\\b(?:blood (?:test|work|draw)|labs|CBC)\\b")),
]
private let PROC_PLAN = Rx("\\b(?:plan(?:ned)?|schedul\\w*|order(?:ed)?|repeat|due|will|book\\w*|refer\\w*|before)\\b")
private let NEXT_VISIT = Rx("\\b(?:next (?:visit|appointment)|follow[- ]?up|return (?:visit|to clinic)|see you)\\b")

private func sortAnswers(_ a: [AvsAnswer]) -> [AvsAnswer] {
    a.enumerated().sorted { x, y in
        if x.element.open != y.element.open { return x.element.open }
        let nx = FactCatalog.def(x.element.candidate.id)?.n ?? 0, ny = FactCatalog.def(y.element.candidate.id)?.n ?? 0
        return nx != ny ? nx < ny : x.offset < y.offset
    }.map(\.element)
}

/// The rules' reading of one summary (deterministic, no model).
public func readAvsRules(_ text: String, document: DocumentKind, title: String, date: String, openFacts: [String], drugs: DrugTable) -> AvsReading {
    let t = String(text.prefix(MAX_AVS_CHARS))
    let lines = t.components(separatedBy: "\n")
    let answers = readNote(NoteDoc(text: t, document: document, title: title, date: date)).map { c -> AvsAnswer in
        let q = c.source.quote
        let line = lines.first { q != nil && $0.contains(q!) }
        let dated = line.flatMap { parseLooseDate($0.replacingOccurrences(of: q ?? "", with: "")) }
        var cand = c
        if let dated, FactCatalog.def(c.id)?.maxAgeMonths != nil, dated <= date {
            cand = Candidate(id: c.id, value: c.value, method: c.method, source: c.source, observedAt: dated, complete: c.complete, qualifier: c.qualifier)
        }
        return AvsAnswer(candidate: cand, open: openFacts.contains(c.id), checked: true)
    }
    var meds: [AvsMedication] = []
    var procs: [AvsProcedure] = []
    var next: AvsNextVisit?
    for clause in clauses(t) {
        for d in drugsIn(clause, drugs) where !meds.contains(where: { $0.drug == d.name }) {
            let startOn = parseLooseDate(clause).flatMap { $0 >= date ? $0 : nil }
            meds.append(AvsMedication(drug: d.name, therapyClass: d.primaryClass, status: medStatus(clause), quote: clause, fromModel: false, checked: true, startOn: startOn))
        }
        if next == nil && NEXT_VISIT.test(clause) {
            if let d = parseLooseDate(clause), d >= date { next = AvsNextVisit(date: d, quote: clause, fromModel: false, checked: true) }
            continue
        }
        if PROC_PLAN.test(clause), drugsIn(clause, drugs).isEmpty,
           let kind = PROCEDURE_PATTERNS.first(where: { $0.1.test(clause) })?.0, !procs.contains(where: { $0.quote == clause }) {
            procs.append(AvsProcedure(kind: kind, quote: clause, fromModel: false, checked: true))
        }
    }
    return AvsReading(answers: sortAnswers(answers), medications: meds, procedures: procs, nextVisit: next)
}

// MARK: - The on-device model

/// Facts the model may answer: the open unknowns it can state as a value, then the Lens facts.
public func answerableFacts(_ openFacts: [String]) -> [String] {
    var seen = Set<String>()
    return (openFacts.filter { [.enum, .number, .integer].contains(FactCatalog.def($0)?.kind) } + LENS_FACTS).filter { seen.insert($0).inserted }
}

public func avsPrompt(_ openFacts: [String], text: String?) -> String {
    let allowed = answerableFacts(openFacts).map { id -> String in
        guard let d = FactCatalog.def(id) else { return id }
        return d.kind == .enum ? "\(id): one of \(d.domain.joined(separator: ", "))" : "\(id): a number\(d.unit.map { " in \($0)" } ?? "")"
    }.joined(separator: "\n")
    var lines = [
        text == nil ? "This is a photo of an After-Visit Summary from a cancer clinic. Copy what it states. Do not guess."
            : "You read an After-Visit Summary from a cancer clinic. Copy what it states. Do not guess.",
        "For every item copy the exact words that state it into \"quote\".",
        "\"answers\": test results or facts it states, only from the list below.",
        "\"medications\": every medicine it names, with status PLANNED (to start), NEW (started today), CURRENT or STOPPED.",
        "\"procedures\": tests or procedures it plans, kind one of \(PROCEDURE_KINDS.joined(separator: ", ")).",
        "\"nextVisit\": the next visit date as YYYY-MM-DD, only if it states one.",
        "", "ALLOWED FACTS AND VALUES", allowed,
    ]
    if let text { lines += ["", "SUMMARY", String(text.prefix(MAX_AVS_CHARS))] }
    lines += ["", "Return JSON: {\"answers\":[],\"medications\":[],\"procedures\":[]}."]
    return lines.joined(separator: "\n")
}

private func written(_ n: Double) -> String { n.rounded() == n ? String(Int(n)) : String(n) }

/// Validates the model's structured reading: closed lists, fact domains, a number written in its
/// quote, a medicine the RxNorm table knows and that its quote itself names, and a verbatim quote.
public func validateAvs(_ reply: JSONValue, text: String?, document: DocumentKind, title: String, date: String, openFacts: [String], drugs: DrugTable) -> AvsReading {
    let hay = text.map(squash)
    let facts = answerableFacts(openFacts)
    let checked = hay != nil
    func quoteOf(_ q: String?) -> String? {
        guard let t = q.map({ String($0.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300)) }), !t.isEmpty else { return nil }
        return hay == nil || hay!.contains(squash(t)) ? t : nil
    }
    let answers = (reply["answers"]?.arrayValue ?? []).prefix(40).compactMap { o -> AvsAnswer? in
        guard let id = o["id"]?.stringValue, facts.contains(id), let v = coerce(id, o["value"]), let q = quoteOf(o["quote"]?.stringValue) else { return nil }
        var w: String?
        if let n = v.finiteNumber {
            w = written(n)
            guard Rx("(^|[^\\d.])\(esc(w!))([^\\d]|$)").test(q) else { return nil }
        }
        let dated = parseLooseDate(w.map { q.replacingOccurrences(of: $0, with: "") } ?? q)
        let observedAt = FactCatalog.def(id)?.maxAgeMonths != nil ? (dated.flatMap { $0 <= date ? $0 : nil } ?? date) : nil
        return AvsAnswer(candidate: Candidate(id: id, value: v, method: .DEVICE_MODEL, source: FactSource(document: document, title: title, date: date, quote: q), observedAt: observedAt), open: openFacts.contains(id), checked: checked)
    }
    let meds = (reply["medications"]?.arrayValue ?? []).prefix(40).compactMap { o -> AvsMedication? in
        guard let q = quoteOf(o["quote"]?.stringValue), let name = o["name"]?.stringValue, let d = drugs.find(name), drugs.find(q) == d else { return nil }
        let st = o["status"]?.stringValue.flatMap(MedStatus.init(rawValue:)) ?? medStatus(q)
        return AvsMedication(drug: d.name, therapyClass: d.primaryClass, status: st, quote: q, fromModel: true, checked: checked, startOn: parseLooseDate(q).flatMap { $0 >= date ? $0 : nil })
    }
    let procs = (reply["procedures"]?.arrayValue ?? []).prefix(40).compactMap { o -> AvsProcedure? in
        guard let q = quoteOf(o["quote"]?.stringValue), let k = o["kind"]?.stringValue, PROCEDURE_KINDS.contains(k) else { return nil }
        return AvsProcedure(kind: k, quote: q, fromModel: true, checked: checked)
    }
    var next: AvsNextVisit?
    if let d = reply["nextVisit"]?["date"]?.stringValue, isIsoDate(d), d >= date, let q = quoteOf(reply["nextVisit"]?["quote"]?.stringValue) {
        next = AvsNextVisit(date: d, quote: q, fromModel: true, checked: checked)
    }
    return AvsReading(answers: sortAnswers(Array(answers)), medications: Array(meds), procedures: Array(procs), nextVisit: next)
}

/// The rules' reading, plus whatever the model found that the rules did not.
public func mergeReadings(_ rules: AvsReading, _ model: AvsReading) -> AvsReading {
    let facts = Set(rules.answers.map(\.candidate.id)), drugs = Set(rules.medications.map(\.drug)), kinds = Set(rules.procedures.map(\.kind))
    return AvsReading(
        answers: sortAnswers(rules.answers + model.answers.filter { !facts.contains($0.candidate.id) }),
        medications: rules.medications + model.medications.filter { !drugs.contains($0.drug) },
        procedures: rules.procedures + model.procedures.filter { !kinds.contains($0.kind) },
        nextVisit: rules.nextVisit ?? model.nextVisit)
}

/// The demo's synthetic summaries (mirror apps/web/src/records/afterVisitSamples.ts; checked by tests).
public enum SampleAfterVisits {
    public static let title = "After-Visit Summary (synthetic)"
    public static let texts: [String: String] = [
        "rosa": [
            "AFTER-VISIT SUMMARY (synthetic)",
            "Patient: Rosa (synthetic) · Breast oncology clinic (synthetic)",
            "Results reviewed today:",
            "Echo 2026-10: LVEF 58%.",
            "Platelets and blood counts were reviewed and are stable.",
            "Plan: start capecitabine 1000 mg/m2 twice daily, days 1-14 every 21 days.",
            "Plan: repeat CT chest, abdomen and pelvis in 9 weeks.",
            "Next visit: 2026-12-15 with blood work before.",
        ].joined(separator: "\n"),
        "daniel": [
            "AFTER-VISIT SUMMARY (synthetic)",
            "Patient: Daniel (synthetic) · Thoracic oncology clinic (synthetic)",
            "ECOG performance status: 1.",
            "Continue osimertinib 80 mg daily.",
            "Plan: repeat MRI brain in 3 months.",
            "Next visit: 2027-01-12.",
        ].joined(separator: "\n"),
        "mei": [
            "AFTER-VISIT SUMMARY (synthetic)",
            "Patient: Mei (synthetic) · Oncology clinic (synthetic)",
            "Plan: start carboplatin and pemetrexed.",
            "Next visit: 2026-12-08.",
        ].joined(separator: "\n"),
    ]
    public static let visitClinician = "Dr. Patel (synthetic)"
    public static let visitPlace = "Oncology clinic (synthetic)"
    public static let visitTime = "10:30"
}
