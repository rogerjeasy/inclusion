// Tools for the on-device judge (PLT-01), the pure half. Apple's on-device model can call tools;
// Inclusion gives it deterministic ones that read only the de-identified summary and today's date,
// so a tool answer never says more than the summary itself (safe for the cloud backup too), and a
// tool call, recordVerdicts(...), is the structured output channel. Its arguments become
// `JudgeReply.tool(args:)` and pass the same fail-closed validator as any other reply.

public enum JudgeTools {
    public static let recordVerdicts = "recordVerdicts"
    public static let lookUpFact = "lookUpFact"
    public static let daysSince = "daysSince"
    public static let latestLab = "latestLab"

    public static let verdictValues = Verdict.allCases.map(\.rawValue)

    /// Labs and function tests by the names a model or a trial text may use.
    static let labAliases: [String: [String]] = [
        "anc": ["anc", "absolute neutrophil count", "neutrophil count", "neutrophils", "neutrophil"],
        "platelets": ["platelets", "platelet", "platelet count", "plt"],
        "hemoglobin": ["hemoglobin", "haemoglobin", "hgb", "hb"],
        "creatinine_clearance": ["creatinine clearance", "crcl", "creatinine"],
        "estimated_gfr": ["estimated gfr", "gfr", "glomerular filtration rate", "kidney function"],
        "bilirubin_x_uln": ["bilirubin", "total bilirubin"],
        "ast_x_uln": ["ast", "sgot", "aspartate aminotransferase"],
        "alt_x_uln": ["alt", "sgpt", "alanine aminotransferase"],
        "lvef_percent": ["lvef", "ejection fraction", "left ventricular ejection fraction"],
        "ecog": ["ecog", "performance status", "ecog performance status"],
    ]

    private static func normalized(_ s: String) -> String {
        let kept = s.lowercased().unicodeScalars.map { c -> Character in
            ("a"..."z").contains(c) || ("0"..."9").contains(c) ? Character(c) : " "
        }
        return String(kept).split(separator: " ").joined(separator: " ")
    }

    /// The summary line for an F label ("F12"), a fact ID ("ecog") or its de-identified name.
    public static func lookUpFact(_ summary: DeidentifiedSummary, _ id: String) -> String {
        let key = id.trimmingASCIIWhitespace()
        let line = summary.lines.first { ordinalEquals($0.label, key.uppercased()) }
            ?? summary.lines.first { ordinalEquals($0.factId, key.lowercased()) }
            ?? summary.lines.first { FactCatalog.def($0.factId)?.deidName.map { ordinalEquals($0, key.lowercased()) } ?? false }
        return line?.text ?? "No fact \"\(String(key.prefix(40)))\" in the facts. Use an F number from the question."
    }

    /// The latest value of a lab or function test, with how old it is, as the summary states it.
    public static func latestLab(_ summary: DeidentifiedSummary, _ name: String) -> String {
        let n = normalized(name)
        let id = labAliases.first { $0.key == n.replacingOccurrences(of: " ", with: "_") || $0.value.contains(n) }?.key
        guard let id, let line = summary.lines.first(where: { $0.factId == id }) else {
            return "No lab named \"\(String(name.prefix(40)))\". Labs: \(labAliases.keys.sorted().joined(separator: ", "))."
        }
        return line.text
    }

    /// Whole days from `date` (YYYY-MM-DD, or YYYY-MM for the first of the month) to `today`.
    public static func daysSince(_ date: String, today: String) -> String {
        let raw = date.trimmingASCIIWhitespace()
        let day = parseIsoDate(raw) ?? (raw.utf8.count == 7 ? parseIsoDate(raw + "-01") : nil)
        guard let day, let now = parseIsoDate(today) else { return "Not a date. Use YYYY-MM-DD." }
        let days = toEpochDay(now) - toEpochDay(day)
        if days < 0 { return "\(formatIsoDate(day)) is \(-days) days in the future." }
        return "\(days) days have passed since \(formatIsoDate(day))."
    }

    /// recordVerdicts' arguments as the validator reads them: `{"verdicts":[{id, verdict, facts}]}`.
    public static func verdictsPayload(_ items: [(id: String, verdict: String, facts: [String])]) -> JSONValue {
        .object(["verdicts": .array(items.map { .object(["id": .string($0.id), "verdict": .string($0.verdict), "facts": .array($0.facts.map(JSONValue.string))]) })])
    }
}

extension String {
    func trimmingASCIIWhitespace() -> String { jsTrim(self) }
}

/// The judge prompt when the answer comes back through the recordVerdicts tool (PLT-01). It stays
/// small: only the facts the batch's questions may cite; the model asks the tools for the rest.
public func buildJudgeToolPrompt(_ summary: DeidentifiedSummary, _ batch: JudgeBatch) -> String {
    var labelOf: [String: String] = [:]
    for l in summary.lines { labelOf[l.factId] = l.label }
    let wanted = Set(batch.questions.flatMap(\.facts))
    let factLines = summary.lines.filter { wanted.contains($0.factId) }.map(\.text)
    let questionLines = batch.questions.map { q in
        "\(q.label) \(q.question) [facts: \(q.facts.compactMap { labelOf[$0] }.joined(separator: ", "))]"
    }
    return ([
        "You check one patient's facts against clinical-trial criteria.",
        "Use only the FACTS and the tools. If the facts do not answer a question, answer UNKNOWN.",
        "APPLIES means the facts show the statement is true for this patient. DOES_NOT_APPLY means the facts show it is false.",
        "Cite the F numbers you used, only from the facts listed for that question. A fact shown as UNKNOWN cannot be cited.",
        "Tools: \(JudgeTools.lookUpFact)(id) returns one fact; \(JudgeTools.latestLab)(name) returns a lab's latest value and its age; \(JudgeTools.daysSince)(date) counts the days from a date to today.",
        "",
        "FACTS",
        factLines.isEmpty ? "(none)" : factLines.joined(separator: "\n"),
        "",
        "QUESTIONS",
    ] + questionLines + [
        "",
        "When you are done, call \(JudgeTools.recordVerdicts) once with one entry per question: id (q1…), verdict (APPLIES, DOES_NOT_APPLY or UNKNOWN) and the F numbers you cited.",
    ]).joined(separator: "\n")
}
