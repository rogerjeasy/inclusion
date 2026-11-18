// Guided Fact Interview (REC-12; mirror apps/web/src/records/interview.ts): for people without
// electronic records. One question per fact, in an order that follows earlier answers (breast
// markers only for breast cancer, and so on). An answer is picked from a form, or typed in the
// person's own words and read by the on-device model, one question per call. The model only maps
// words to one value from the fact's closed list and must quote the words it used; it never does
// date arithmetic or builds lists, so date and list facts are form-only. Nothing is saved until the
// person confirms the value.
import Foundation
import InclusionDomain

public struct InterviewStep: Sendable {
    public let id: String
    /// Asked only when earlier answers make it relevant.
    let when: (@Sendable (_ value: (String) -> JSONValue?) -> Bool)?
}

private let isBreast: @Sendable ((String) -> JSONValue?) -> Bool = { $0("primary_cancer")?.stringValue == "BREAST" }
private let isLung: @Sendable ((String) -> JSONValue?) -> Bool = { $0("primary_cancer")?.stringValue == "NSCLC" }

public let INTERVIEW_STEPS: [InterviewStep] = [
    InterviewStep(id: "primary_cancer", when: nil),
    InterviewStep(id: "age_years", when: nil),
    InterviewStep(id: "sex_at_birth", when: nil),
    InterviewStep(id: "pregnancy_status", when: { $0("sex_at_birth")?.stringValue != "MALE" }),
    InterviewStep(id: "stage", when: nil),
    InterviewStep(id: "histology", when: nil),
    InterviewStep(id: "brain_mets_status", when: nil),
    InterviewStep(id: "measurable_disease", when: nil),
    InterviewStep(id: "er_status", when: isBreast),
    InterviewStep(id: "pr_status", when: isBreast),
    InterviewStep(id: "her2_status", when: isBreast),
    InterviewStep(id: "germline_brca", when: isBreast),
    InterviewStep(id: "egfr_status", when: isLung),
    InterviewStep(id: "alk_status", when: isLung),
    InterviewStep(id: "pdl1_tps_percent", when: isLung),
    InterviewStep(id: "prior_lines_metastatic", when: nil),
    InterviewStep(id: "prior_therapy_classes", when: nil),
    InterviewStep(id: "last_systemic_therapy_date", when: nil),
    InterviewStep(id: "ecog", when: nil),
    InterviewStep(id: "conditions", when: nil),
    InterviewStep(id: "allergies", when: nil),
]

public struct PlannedStep: Sendable, Equatable {
    public let id: String
    /// Already confirmed: shown as known, and skipped when the interview starts.
    public let known: Bool
}

/// The questions that apply now, given what is already confirmed.
public func interviewPlan(_ store: FactStore) -> [PlannedStep] {
    let value: (String) -> JSONValue? = { id in store[id]?.status == .CONFIRMED ? store[id]?.value : nil }
    return INTERVIEW_STEPS.filter { $0.when?(value) ?? true }.map { PlannedStep(id: $0.id, known: store[$0.id]?.status == .CONFIRMED) }
}

/// Whether a fact can be answered in free text (read by the on-device model).
public func acceptsFreeText(_ id: String) -> Bool {
    switch FactCatalog.def(id)?.kind { case .enum?, .boolean?, .integer?, .number?: true; default: false }
}

public let MAX_ANSWER_CHARS = 500

/// Guidance for facts whose words map to values in a way a model may not know.
private let HINTS: [String: String] = [
    "ecog": "ECOG: 0 = fully active; 1 = can do light work, limited in hard activity; 2 = up and about more than half the day, cannot work; 3 = in bed or a chair more than half the day; 4 = in bed or a chair all day.",
    "her2_status": "HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE.",
    "er_status": "ER: under 1% is NEGATIVE, 1 to 10% is LOW, over 10% is POSITIVE.",
    "prior_lines_metastatic": "Count separate treatment plans for cancer that has spread. Return a whole number.",
    "pregnancy_status": "If pregnancy cannot apply to the person, use NOT_APPLICABLE.",
]

private func fmt(_ n: Double?) -> String { n.map { $0.rounded() == $0 ? String(Int64($0)) : String($0) } ?? "" }

private func allowed(_ id: String) -> String {
    guard let d = FactCatalog.def(id) else { return "" }
    if d.kind == .enum { return "one of \(d.domain.joined(separator: ", "))" }
    if d.kind == .boolean { return "true or false" }
    let range = d.minimum != nil || d.maximum != nil ? " from \(fmt(d.minimum)) to \(fmt(d.maximum))" : ""
    return "a \(d.kind == .integer ? "whole number" : "number")\(d.unit.map { " in \($0)" } ?? "")\(range)"
}

/// One whitespace-collapsed line of at most MAX_ANSWER_CHARS, or nil when empty.
public func cleanAnswer(_ raw: String) -> String? {
    let s = String(Rx("\\s+").replace(raw, with: " ").trimmingCharacters(in: .whitespaces).prefix(MAX_ANSWER_CHARS))
    return s.isEmpty ? nil : s
}

/// One question per call. The person's answer is the only private input.
public func interviewPrompt(_ id: String, _ answer: String) -> String {
    ([
        "A person answered one question about their own health. Read only their answer.",
        "The fact is \"\(id)\". Its value must be \(allowed(id)).",
    ] + (HINTS[id].map { [$0] } ?? []) + [
        "If the answer does not clearly state the value, return {\"value\":null,\"quote\":\"\"}. Do not guess.",
        "Copy the exact words from the answer that state the value into \"quote\".",
        "",
        "ANSWER",
        String(answer.prefix(MAX_ANSWER_CHARS)),
        "",
        "Return JSON: {\"value\":...,\"quote\":\"...\"}",
    ]).joined(separator: "\n")
}

public struct InterviewReading: Sendable, Equatable {
    public let value: JSONValue
    public let quote: String
    public init(value: JSONValue, quote: String) { self.value = value; self.quote = quote }
}

private let NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"]

/// Whether text states the number, in digits or (0–12) as an English word.
public func mentionsNumber(_ text: String, _ n: Double) -> Bool {
    let lit = NSRegularExpression.escapedPattern(for: jsNumber(n))
    if Rx("(?<![\\d.])" + lit + "(?![\\d]|\\.\\d)").test(text) { return true }
    guard n.rounded() == n, n >= 0, Int(n) < NUMBER_WORDS.count else { return false }
    return Rx("\\b" + NUMBER_WORDS[Int(n)] + "\\b").test(text)
}

/// Fail-closed: the value must be in the fact's domain and the quote must be in the answer.
public func validateInterview(_ id: String, _ reply: JSONValue, _ answer: String) -> InterviewReading? {
    guard let quote = reply["quote"]?.stringValue, let value = reply["value"], value != .null else { return nil }
    let q = String(quote.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300))
    guard !q.isEmpty, squash(answer).contains(squash(q)), let d = FactCatalog.def(id), acceptsFreeText(id) else { return nil }
    switch d.kind {
    case .boolean:
        if value == true || value.stringValue == "true" { return InterviewReading(value: true, quote: q) }
        if value == false || value.stringValue == "false" { return InterviewReading(value: false, quote: q) }
        return nil
    case .integer, .number:
        // Strictly a number: never a word the coercion would strip to digits ("unknown" -> 0, "1-2" -> 12).
        let n: Double? = value.finiteNumber ?? value.stringValue.flatMap { s in
            Rx(#"^\s*-?\d+(?:\.\d+)?\s*$"#).test(s) ? Double(s.trimmingCharacters(in: .whitespaces)) : nil
        }
        guard let n, let v = coerce(id, .number(n)), let x = v.finiteNumber, mentionsNumber(q, x) else { return nil }
        return InterviewReading(value: v, quote: q)
    default:
        guard q.filter({ !$0.isWhitespace }).count >= 3, let v = coerce(id, value) else { return nil }
        return InterviewReading(value: v, quote: q)
    }
}

/// The text form (JSON, possibly fenced) of the same check.
public func validateInterview(_ id: String, _ reply: String, _ answer: String) -> InterviewReading? {
    RecordsJSON.parse(unfence(reply)).flatMap { validateInterview(id, $0, answer) }
}
