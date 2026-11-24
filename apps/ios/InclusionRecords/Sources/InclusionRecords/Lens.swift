// Pathology Lens, model half (mirror apps/web/src/records/notes/lens.ts). The on-device model proposes
// facts from a closed list, each with a quote; nothing it says is trusted until validated. On iOS the
// model is Apple's on-device model (Foundation Models' SystemLanguageModel), called directly:
// firebase-ios-sdk has no on-device or hybrid inference (13.x removed its interim HybridModel). It answers through guided generation
// (a @Generable reading), text only (no Report Snap), and never falls back to the cloud.
import Foundation
import InclusionDomain

public let LENS_FACTS = [
    "histology", "stage", "er_status", "pr_status", "her2_status", "germline_brca", "pik3ca_status", "esr1_status",
    "egfr_status", "alk_status", "ros1_status", "kras_g12c_status", "braf_v600e_status", "met_exon14_status",
    "ret_status", "ntrk_status", "erbb2_status", "pdl1_tps_percent", "brain_mets_status", "ecog", "lvef_percent",
]

private func allowedValues() -> String {
    LENS_FACTS.map { id in
        guard let d = FactCatalog.def(id) else { return id }
        return d.kind == .enum ? "\(id): one of \(d.domain.joined(separator: ", "))" : "\(id): a number\(d.unit.map { " in \($0)" } ?? "")"
    }.joined(separator: "\n")
}

public func lensPrompt(_ text: String) -> String {
    [
        "You read one medical report and copy facts from it. Do not guess.",
        "Only report a fact if the report states it. Copy the exact words that state it into \"quote\".",
        "HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE.",
        "ER: under 1% is NEGATIVE, 1 to 10% is LOW, over 10% is POSITIVE.",
        "", "ALLOWED FACTS AND VALUES", allowedValues(), "", "REPORT", String(text.prefix(6000)), "",
        "Return JSON: {\"facts\":[{\"id\":\"...\",\"value\":\"...\",\"quote\":\"...\"}]}. Return {\"facts\":[]} if none.",
    ].joined(separator: "\n")
}

/// Lower-case, single-spaced: how quotes are matched against their source text.
func squash(_ s: String) -> String { Rx("\\s+").replace(s, with: " ").trimmingCharacters(in: .whitespaces).lowercased() }

/// A model's value for one fact, coerced into the fact's domain and bounds, or nil.
func coerce(_ id: String, _ v: JSONValue?) -> JSONValue? {
    guard let d = FactCatalog.def(id), let v else { return nil }
    switch d.kind {
    case .enum:
        let s = Rx("[\\s-]+").replace((v.stringValue ?? "").trimmingCharacters(in: .whitespaces).uppercased(), with: "_")
        return d.domain.contains(s) ? .string(s) : nil
    case .integer, .number:
        let n = v.finiteNumber ?? Double(Rx("[^\\d.]").replace(v.stringValue ?? "", with: ""))
        guard let n, n.isFinite, d.kind == .number || n.rounded() == n else { return nil }
        if let lo = d.minimum, n < lo { return nil }
        if let hi = d.maximum, n > hi { return nil }
        return .number(n)
    default: return nil
    }
}

/// Strips one surrounding Markdown code fence, which models often add around JSON.
func unfence(_ text: String) -> String {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if let m = Rx(#"^```(?:json)?\s*\n?([\s\S]*?)\n?```$"#).first(t) { return (m.g(1) ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    return t
}

/// Validates a text reply (JSON, possibly fenced) with the same rules as a structured one.
public func validateLens(_ reply: String, _ doc: NoteDoc) -> [Candidate] {
    guard let parsed = RecordsJSON.parse(unfence(reply)) else { return [] }
    return validateLens(parsed, doc)
}

/// Validates the model's structured reading `{"facts":[{id, value, quote}]}`: every id must be on the
/// closed list, every value in its fact's domain, and every quote in the report (case and spacing
/// aside). Anything else is dropped; nothing is ever upgraded.
public func validateLens(_ reply: JSONValue, _ doc: NoteDoc) -> [Candidate] {
    guard let list = reply["facts"]?.arrayValue else { return [] }
    let hay = squash(doc.text)
    return list.prefix(40).compactMap { item in
        guard let id = item["id"]?.stringValue, LENS_FACTS.contains(id), let quote = item["quote"]?.stringValue,
              let v = coerce(id, item["value"]) else { return nil }
        let q = String(quote.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300))
        guard !q.isEmpty, hay.contains(squash(q)) else { return nil }
        let labLike = id == "ecog" || id == "lvef_percent"
        return Candidate(id: id, value: v, method: .DEVICE_MODEL,
                         source: FactSource(document: doc.document, title: doc.title, date: doc.date, quote: q, ref: doc.ref),
                         observedAt: doc.date != nil && labLike ? doc.date : nil)
    }
}

public func newOnly(_ rules: [Candidate], _ model: [Candidate]) -> [Candidate] {
    let seen = Set(rules.map(\.id))
    return model.filter { !seen.contains($0.id) }
}
