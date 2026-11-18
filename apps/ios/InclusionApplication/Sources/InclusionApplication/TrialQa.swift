// Trial Q&A (TRI-10; mirror apps/web/src/application/patient/trialQa.ts): ask one question about one
// trial, answered by the on-device model from that trial's public text only, with the sentences it
// relied on. It is scoped to the trial and is not a health chat: the model may only answer from
// numbered public sentences, must cite them, and says "not found" otherwise. Nothing it says is
// trusted: an answer without valid citations, or any malformed reply, becomes NOT_FOUND (fail
// closed, like MAT-03). It always runs on the device, because the question could hold personal details.
import Foundation
import InclusionDomain

public let QA_MAX_QUESTION = 300
private let QA_MAX_ANSWER = 700
private let MAX_SOURCES = 80
private let MAX_SOURCE_CHARS = 400

public enum QaSourceKind: String, Sendable { case SUMMARY, INCLUSION, EXCLUSION, QUESTION, BURDEN, SITES }

public struct QaSource: Sendable, Equatable {
    /// "S1", "S2", … as shown to the model.
    public let id: String
    public let kind: QaSourceKind
    public let text: String
}

public enum QaResult: Sendable, Equatable {
    case answer(String, cites: [QaSource])
    case notFound
}

private func collapse(_ s: String) -> String { s.split(whereSeparator: \.isWhitespace).joined(separator: " ") }
private func clip(_ s: String) -> String { String(collapse(s).prefix(MAX_SOURCE_CHARS)) }

/// The trial's public sentences, numbered. Only these can reach the prompt besides the question.
public func qaSources(_ p: CriteriaProgram) -> [QaSource] {
    var raw: [(QaSourceKind, String)] = [(.SUMMARY, p.title)]
    let marked = p.plainSummary.replacingOccurrences(of: #"(?<=[.!?])\s+"#, with: "\u{1F}", options: .regularExpression)
    let sentences = marked.split(separator: "\u{1F}").map(String.init)
    raw += sentences.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.map { (.SUMMARY, $0) }
    raw += p.hard.map { ($0.kind == .inclusion ? .INCLUSION : .EXCLUSION, $0.span) }
    raw += p.soft.map { (.QUESTION, $0.span) }
    raw += p.burden.map { (.BURDEN, $0.span) }
    var cities: [String] = []
    for s in p.sites where s.status.rawValue == "RECRUITING" {
        let c = s.state.map { "\(s.city), \($0)" } ?? s.city
        if !cities.contains(c) { cities.append(c) }
    }
    if !cities.isEmpty { raw.append((.SITES, "Recruiting sites (\(cities.count)): \(cities.prefix(25).joined(separator: "; "))")) }
    var seen = Set<String>(), out: [QaSource] = []
    for (kind, t) in raw {
        let text = clip(t)
        if text.isEmpty || !seen.insert(text).inserted { continue }
        out.append(QaSource(id: "S\(out.count + 1)", kind: kind, text: text))
        if out.count == MAX_SOURCES { break }
    }
    return out
}

private let LABEL: [QaSourceKind: String] = [
    .SUMMARY: "summary", .INCLUSION: "who can join", .EXCLUSION: "who cannot join", .QUESTION: "rule", .BURDEN: "what the study asks", .SITES: "sites",
]

/// One line, bounded; nil when too short to be a question.
public func cleanQuestion(_ q: String) -> String? {
    let s = String(collapse(q).prefix(QA_MAX_QUESTION))
    return s.count >= 3 ? s : nil
}

public func qaPrompt(_ sources: [QaSource], _ question: String) -> String {
    ([
        "You answer one question about one clinical trial, using ONLY the numbered sentences below.",
        "Rules:",
        "- If the sentences do not answer the question, return {\"found\":false,\"answer\":\"\",\"cites\":[]}.",
        "- Never give medical advice, never say whether the reader can join, and never guess.",
        "- Answer in 1 to 3 short, plain sentences (grade 6 reading level), in English.",
        "- In \"cites\", list the IDs (like \"S3\") of every sentence your answer relies on.",
        "",
        "SENTENCES",
    ] + sources.map { "\($0.id) (\(LABEL[$0.kind]!)): \($0.text)" } + [
        "",
        "QUESTION",
        question,
        "",
        "Return JSON: {\"found\":true,\"answer\":\"...\",\"cites\":[\"S1\"]}",
    ]).joined(separator: "\n")
}

/// Wording that tells the reader they can or can't join: only the study team decides (I7).
private let VERDICT = [
    #"\b(?:you|you're|you are)\b[^.!?]{0,40}\b(?:eligible|ineligible|qualif(?:y|ies|ied)|accepted|a (?:good )?(?:fit|match|candidate))\b"#,
    #"\b(?:you|you're|you are)\b[^.!?]{0,20}\b(?:can|could|should|will|may)\s+(?:not\s+)?(?:join|enrol+|take part|participate|sign up)\b"#,
    #"\b(?:may|might|would) be eligible\b"#,
]

/// Fail-closed validation: every cited ID must exist, and an answer needs at least one cite.
public func validateQa(_ reply: JSONValue, _ sources: [QaSource]) -> QaResult {
    guard reply["found"] == true, let raw = reply["answer"]?.stringValue, let cites = reply["cites"]?.arrayValue else { return .notFound }
    let answer = collapse(raw)
    guard !answer.isEmpty, answer.count <= QA_MAX_ANSWER else { return .notFound }
    if VERDICT.contains(where: { answer.range(of: $0, options: [.regularExpression, .caseInsensitive]) != nil }) { return .notFound }
    let ids = cites.compactMap(\.stringValue)
    guard ids.count == cites.count else { return .notFound }
    var unique: [String] = []
    for id in ids.map({ $0.trimmingCharacters(in: .whitespaces) }) where !unique.contains(id) { unique.append(id) }
    let byId = Dictionary(sources.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    guard !unique.isEmpty, unique.allSatisfy({ byId[$0] != nil }) else { return .notFound }
    let cited = unique.map { byId[$0]! }
    // Every number in the answer must come from the cited sentences (no invented doses or dates).
    let text = cited.map(\.text).joined(separator: " ")
    let numbers = answer.matches(of: /\d+(?:[.,]\d+)?/).map { String($0.output) }
    if numbers.contains(where: { !text.contains($0) }) { return .notFound }
    return .answer(answer, cites: cited)
}
