// Soft-question judging, the pure half (architecture §10.3–10.5, MAT-02/MAT-03).
// planJudging dedupes and batches questions; buildJudgePrompt renders the only prompt a
// JudgeModel receives; validateJudgeReply fails closed on anything it cannot prove.

public let maxBatchSize = 5
/// In UTF-16 code units, like JavaScript's `length`.
public let maxQuestionChars = 300

public struct JudgeQuestion: Sendable, Equatable {
    /// `q1`…`q5`, local to the batch: what the model answers by.
    public let label: String
    public let qhash: String
    public let question: String
    /// The facts the judge may cite, as facts-onc-1 IDs in summary order.
    public let facts: [String]

    public init(label: String, qhash: String, question: String, facts: [String]) {
        self.label = label
        self.qhash = qhash
        self.question = question
        self.facts = facts
    }
}

public struct JudgeBatch: Sendable, Equatable {
    public let questions: [JudgeQuestion]

    public init(questions: [JudgeQuestion]) { self.questions = questions }
}

/// Collects the soft questions of the shortlisted trials that have no cached verdict, dedupes
/// them by qhash (identical questions are judged once), groups questions that need the same
/// facts, and splits them into batches of `batchSize` (at most 5; drop to 3 when replies run
/// long, §10.3).
public func planJudging(
    _ results: ScreeningResults, _ trials: [CriteriaProgram], _ verdicts: Verdicts, batchSize: Int? = nil
) -> [JudgeBatch] {
    let size = max(1, min(maxBatchSize, batchSize ?? maxBatchSize))
    let byId = indexTrials(trials)
    var pending: [String: (question: String, facts: [String])] = [:]
    for nctId in results.shortlist.sorted(by: { compareText($0, $1) < 0 }) {
        guard let trial = byId[nctId] else { continue }
        for q in trial.soft {
            if verdicts[q.qhash] != nil { continue }
            let length = jsLength(q.question)
            if length == 0 || length > maxQuestionChars { continue }  // I10
            if let entry = pending[q.qhash] {
                pending[q.qhash] = (entry.question, entry.facts + q.facts)
            } else {
                pending[q.qhash] = (q.question, q.facts)
            }
        }
    }
    let items = pending.map { qhash, e in
        let facts = sortFactIds(e.facts.filter { FactCatalog.def($0) != nil })
        let signature = facts.map { f in
            let n = String(FactCatalog.def(f)?.n ?? 0)
            return String(repeating: "0", count: max(0, 3 - n.count)) + n
        }.joined(separator: ",")
        return (qhash: qhash, question: e.question, facts: facts, signature: signature)
    }.sorted { a, b in
        let bySignature = compareText(a.signature, b.signature)
        return bySignature != 0 ? bySignature < 0 : compareText(a.qhash, b.qhash) < 0
    }

    return stride(from: 0, to: items.count, by: size).map { start in
        let chunk = items[start..<min(start + size, items.count)]
        return JudgeBatch(
            questions: chunk.enumerated().map { j, it in
                JudgeQuestion(label: "q\(j + 1)", qhash: it.qhash, question: it.question, facts: it.facts)
            })
    }
}

/// The judge prompt (§6.5). It can only be built from a summary and public questions.
public func buildJudgePrompt(_ summary: DeidentifiedSummary, _ batch: JudgeBatch) -> String {
    var labelOf: [String: String] = [:]
    for l in summary.lines { labelOf[l.factId] = l.label }
    let questionLines = batch.questions.map { q in
        let cite = q.facts.compactMap { labelOf[$0] }
        return "\(q.label) \(q.question) [facts: \(cite.joined(separator: ", "))]"
    }
    return ([
        "You check one patient's facts against clinical-trial criteria.",
        "Use only the FACTS. If the facts do not answer a question, answer UNKNOWN.",
        "APPLIES means the facts show the statement is true for this patient. DOES_NOT_APPLY means the facts show it is false.",
        "Cite the F numbers you used, only from the facts listed for that question. A fact shown as UNKNOWN cannot be cited.",
        "",
        "FACTS",
        summary.text,
        "",
        "QUESTIONS",
    ] + questionLines + [
        "",
        #"Return only JSON, one object per question: [{"id":"q1","verdict":"APPLIES|DOES_NOT_APPLY|UNKNOWN","facts":["F…"]}]"#,
    ]).joined(separator: "\n")
}

// MARK: - Fail-closed validator (§10.5)

public enum JudgeError: String, Sendable, Codable {
    case timeout = "TIMEOUT"
    case busy = "BUSY"
    case quota = "QUOTA"
    case sdk = "SDK"
}

/// What came back from the model call. iOS returns a tool call's arguments, already parsed (PLT-01).
public enum JudgeReply: Sendable, Equatable {
    case text(String)
    case tool(args: JSONValue)
    case error(JudgeError)
}

extension JudgeReply: Decodable {
    private enum CodingKeys: String, CodingKey { case kind, text, args, error }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .kind) {
        case "TEXT": self = .text(try c.decode(String.self, forKey: .text))
        case "TOOL": self = .tool(args: try c.decodeIfPresent(JSONValue.self, forKey: .args) ?? .null)
        case "ERROR": self = .error(try c.decode(JudgeError.self, forKey: .error))
        case let kind:
            throw DecodingError.dataCorruptedError(forKey: .kind, in: c, debugDescription: "unknown reply kind \(kind)")
        }
    }
}

public enum ValidationReason: String, Sendable, Codable {
    case accepted = "ACCEPTED"
    case modelUnknown = "MODEL_UNKNOWN"
    case modelError = "MODEL_ERROR"
    case malformed = "MALFORMED"
    case schemaMismatch = "SCHEMA_MISMATCH"
    case missing = "MISSING"
    case duplicate = "DUPLICATE"
    case invalidVerdict = "INVALID_VERDICT"
    case uncited = "UNCITED"
    case citedUnavailableFact = "CITED_UNAVAILABLE_FACT"
    case citedFactNotInQuestion = "CITED_FACT_NOT_IN_QUESTION"
    /// The on-device audit (Audit.swift) gave a different answer: definitive UNKNOWN.
    case auditDisagreed = "AUDIT_DISAGREED"
    /// The on-device audit could not be read: UNKNOWN, retried by the next screening.
    case auditFailed = "AUDIT_FAILED"

    /// Transient failures are retried instead of cached.
    var isTransient: Bool {
        self == .modelError || self == .malformed || self == .schemaMismatch || self == .missing
    }
}

public struct ValidatedVerdict: Sendable, Equatable {
    public let label: String
    public let qhash: String
    public let verdict: Verdict
    public let reason: ValidationReason
    /// Cited fact IDs, for ACCEPTED verdicts.
    public let facts: [String]
    /// Whether the verdict may enter verdictCache. Transient failures are retried instead.
    public let cacheable: Bool
}

/// Strips one surrounding Markdown code fence, which models often add around JSON
/// (the TypeScript `/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/` on the trimmed text).
func unfence(_ text: String) -> String {
    let t = jsTrim(text)
    let scalars = Array(t.unicodeScalars)
    let tick: Unicode.Scalar = "`"
    guard scalars.count >= 6, scalars[0..<3].allSatisfy({ $0 == tick }),
          scalars[(scalars.count - 3)...].allSatisfy({ $0 == tick })
    else { return t }
    var inner = scalars[3..<(scalars.count - 3)]
    if inner.starts(with: "json".unicodeScalars) { inner = inner.dropFirst(4) }
    // The regex drops leading whitespace and one trailing newline; the result is trimmed anyway.
    var out = String.UnicodeScalarView()
    out.append(contentsOf: inner)
    return jsTrim(String(out))
}

private struct RawItem {
    let id: String
    let verdict: String
    let facts: [String]
}

/// Strict shape check: an array (or `{"verdicts": [...]}`) of {id, verdict, facts} with no
/// other fields.
private func parseItems(_ payload: JSONValue) -> [RawItem]? {
    let list: [JSONValue]
    switch payload {
    case .array(let a): list = a
    case .object(let o):
        guard o.count == 1, let a = o["verdicts"]?.arrayValue else { return nil }
        list = a
    default: return nil
    }
    var items: [RawItem] = []
    for it in list {
        guard let o = it.objectValue else { return nil }
        if o.keys.contains(where: { $0 != "id" && $0 != "verdict" && $0 != "facts" }) { return nil }
        guard let id = o["id"]?.stringValue, let verdict = o["verdict"]?.stringValue,
              let factsArray = o["facts"]?.arrayValue
        else { return nil }
        let facts = factsArray.compactMap(\.stringValue)
        guard facts.count == factsArray.count else { return nil }
        items.append(RawItem(id: id, verdict: verdict, facts: facts))
    }
    return items
}

/// Validates one model reply against its batch and the summary it was built from. Every rule
/// turns the affected verdict, or the whole batch, into UNKNOWN; nothing is ever upgraded.
public func validateJudgeReply(
    _ reply: JudgeReply, _ batch: JudgeBatch, _ summary: DeidentifiedSummary
) -> [ValidatedVerdict] {
    func unknown(_ q: JudgeQuestion, _ reason: ValidationReason) -> ValidatedVerdict {
        ValidatedVerdict(
            label: q.label, qhash: q.qhash, verdict: .unknown, reason: reason, facts: [],
            cacheable: !reason.isTransient)
    }
    func all(_ reason: ValidationReason) -> [ValidatedVerdict] {
        batch.questions.map { unknown($0, reason) }
    }

    let payload: JSONValue
    switch reply {
    case .error:
        return all(.modelError)
    case .text(let text):
        guard let parsed = try? JSONValue.parse(unfence(text)) else { return all(.malformed) }
        payload = parsed
    case .tool(let args):
        payload = args
    }
    guard let items = parseItems(payload) else { return all(.schemaMismatch) }

    let lines = Dictionary(summary.lines.map { ($0.label, $0) }, uniquingKeysWith: { _, last in last })

    return batch.questions.map { q in
        let answers = items.filter { ordinalEquals($0.id, q.label) }
        if answers.isEmpty { return unknown(q, .missing) }
        if answers.count > 1 { return unknown(q, .duplicate) }
        let a = answers[0]
        guard let verdict = Verdict.allCases.first(where: { ordinalEquals($0.rawValue, a.verdict) }) else {
            return unknown(q, .invalidVerdict)
        }
        if verdict == .unknown { return unknown(q, .modelUnknown) }
        if a.facts.isEmpty { return unknown(q, .uncited) }
        var cited: [String] = []
        for label in a.facts {
            guard let line = lines[label], ordinalEquals(line.label, label), !line.unknown else {
                return unknown(q, .citedUnavailableFact)
            }
            if !q.facts.containsOrdinal(line.factId) { return unknown(q, .citedFactNotInQuestion) }
            cited.append(line.factId)
        }
        return ValidatedVerdict(
            label: q.label, qhash: q.qhash, verdict: verdict, reason: .accepted, facts: sortFactIds(cited),
            cacheable: true)
    }
}

/// Merges validated verdicts into the cache; transient failures are left out to be retried.
public func mergeVerdicts(_ verdicts: Verdicts, _ validated: [ValidatedVerdict]) -> Verdicts {
    var next = verdicts
    for v in validated where v.cacheable { next[v.qhash] = v.verdict }
    return next
}
