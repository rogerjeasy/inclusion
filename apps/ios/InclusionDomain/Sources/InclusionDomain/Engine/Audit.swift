// On-device audit of the judge (the pure half; port of apps/web/src/domain/engine/audit.ts). An
// on-device model is weakest on numbers: thresholds, "more than" against "at least", units, equal
// values, months against days. So every definite verdict a device gives (APPLIES or DOES_NOT_APPLY,
// accepted by the validator) is asked again, one question at a time, with a stricter prompt that
// makes the model copy the fact value and compare it before it answers. The answer is kept only when
// both readings agree; anything else fails closed to UNKNOWN. Like the judge prompt, the audit prompt
// can only be built from the de-identified summary and a public question, and it only ever shows the
// facts that question lists. packages/conformance/audit/audit.json keeps the three engines identical.

/// The audit's verdict words, in the order the schema lists them.
public let auditVerdictValues = ["TRUE", "FALSE", "UNKNOWN"]

/// The audit's structured output (the web's AUDIT_RESPONSE_SCHEMA). `value` and `check` give the
/// model room to compare; only `verdict` is used. On iOS the same shape is a @Generable reading.
public let auditResponseSchema: JSONValue = [
    "type": "object",
    "properties": [
        "value": ["type": "string"],
        "check": ["type": "string"],
        "verdict": ["type": "string", "enum": .array(auditVerdictValues.map(JSONValue.string))],
    ],
    "required": ["value", "check", "verdict"],
]

/// The audit prompt for one question: only the summary lines that question lists.
public func buildAuditPrompt(_ summary: DeidentifiedSummary, _ q: JudgeQuestion) -> String {
    let lines = summary.lines.filter { q.facts.containsOrdinal($0.factId) }.map(\.text)
    return ([
        "You check ONE statement about a patient against the FACTS. Be strict: most mistakes come from numbers.",
        #"Steps: 1) copy the fact value the statement depends on into "value". 2) in "check", compare it with the statement exactly: watch units, "at least" (>=) vs "more than" (>), equal values, and months vs days. 3) verdict TRUE only if the facts prove the statement, FALSE only if they disprove it, otherwise UNKNOWN."#,
        "",
        "FACTS",
    ] + (lines.isEmpty ? ["(none)"] : lines) + [
        "",
        "STATEMENT",
        q.question,
        "",
        #"Return only JSON: {"value":"…","check":"…","verdict":"TRUE|FALSE|UNKNOWN"}"#,
    ]).joined(separator: "\n")
}

/// The questions of a validated batch that the audit asks again: accepted, definite verdicts.
public func auditTargets(_ validated: [ValidatedVerdict], _ batch: JudgeBatch) -> [JudgeQuestion] {
    let definite = validated.filter { $0.reason == .accepted && $0.verdict != .unknown }.map(\.qhash)
    return batch.questions.filter { definite.containsOrdinal($0.qhash) }
}

private let auditKeys = ["value", "check", "verdict"]

/// The audit's verdict, read strictly: one object with only `value`, `check` and `verdict`, all
/// strings, `verdict` one of TRUE, FALSE, UNKNOWN. Anything else, or an error, is nil. A tool call's
/// (or a guided generation's) arguments are read the same way as text.
public func readAuditReply(_ reply: JudgeReply) -> Verdict? {
    let payload: JSONValue
    switch reply {
    case .error: return nil
    case .tool(let args): payload = args
    case .text(let text):
        guard let parsed = try? JSONValue.parse(unfence(text)) else { return nil }
        payload = parsed
    }
    guard let o = payload.objectValue else { return nil }
    if o.keys.contains(where: { !auditKeys.containsOrdinal($0) }) { return nil }
    guard o["value"]?.stringValue != nil, o["check"]?.stringValue != nil,
          let verdict = o["verdict"]?.stringValue
    else { return nil }
    if ordinalEquals(verdict, "TRUE") { return .applies }
    if ordinalEquals(verdict, "FALSE") { return .doesNotApply }
    if ordinalEquals(verdict, "UNKNOWN") { return .unknown }
    return nil
}

/// Combines a validated verdict with its audit. An accepted definite verdict stays only when the
/// audit agrees. A disagreement (including an audit UNKNOWN) is a definitive UNKNOWN; an audit that
/// could not be read (an error, a malformed reply, or an answer not computed on the device: pass
/// nil) is a transient UNKNOWN that stays out of the cache, so the next screening asks again.
/// Verdicts that were not audited pass through unchanged.
public func applyAudit(_ v: ValidatedVerdict, _ audit: Verdict?) -> ValidatedVerdict {
    if v.reason != .accepted || v.verdict == .unknown { return v }
    if audit == v.verdict { return v }
    return ValidatedVerdict(
        label: v.label, qhash: v.qhash, verdict: .unknown, reason: audit == nil ? .auditFailed : .auditDisagreed,
        facts: [], cacheable: audit != nil)
}
