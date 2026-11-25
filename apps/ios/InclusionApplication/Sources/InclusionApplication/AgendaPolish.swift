// Optional polishing of the agenda's wording, ON THE DEVICE (a port of
// apps/web/src/application/patient/agendaPolish.ts). The lines carry the patient's facts, so the
// prompt goes only to the device-only port (DeviceTask.agendaPolish). The validator fails closed,
// line by line: a rewrite is kept only when it keeps every number and every protected value of the
// original, adds no promise of eligibility and stays short; otherwise the original wording stands.
// The shared brief never carries polished text. Conformance: packages/conformance/visits/agenda-polish.json.
import Foundation
import InclusionDomain

/// One agenda line as the patient reads it, and the shown values a rewrite must keep verbatim.
public struct AgendaLine: Sendable, Equatable {
    public let id: String
    public let text: String
    public let keep: [String]
    public init(id: String, text: String, keep: [String]) { self.id = id; self.text = text; self.keep = keep }
}

public let polishLanguages: [String: String] = ["en": "English", "fr": "French", "es": "Spanish", "de": "German", "it": "Italian"]
public let maxPolishLines = 20
public let minPolishedChars = 8
public let maxPolishedChars = 280

/// Words a rewrite may not introduce (invariant I7: never "eligible", never a guarantee).
private let bannedStems = ["eligib", "éligib", "elegib", "berechtigt", "guarant", "garant"]

/// The device-only prompt; nil when there is nothing to polish or the language is unknown.
public func polishPrompt(_ lines: [AgendaLine], language: String) -> String? {
    guard let name = polishLanguages[language] else { return nil }
    let use = lines.prefix(maxPolishLines)
    if use.isEmpty { return nil }
    return ([
        "You polish the wording of a patient's questions for a medical visit, in \(name).",
        "Rewrite each line so it sounds warm, clear and natural, at a grade 6 to 8 reading level.",
        "Keep the meaning of each line. Keep every number, date, trial ID, test name and medicine name exactly as written.",
        "Do not add facts, advice or new questions. Do not say that anyone is eligible.",
        "Answer with JSON only: {\"items\":[{\"id\":\"...\",\"text\":\"...\"}]}, one item per line, with the same ids.",
        "Lines:",
    ] + use.map { "[\($0.id)] \($0.text)" }).joined(separator: "\n")
}

/// Runs of space, tab, CR and LF become one space; then the ends are trimmed.
private func collapse(_ s: String) -> String {
    var out = String.UnicodeScalarView()
    var inSpace = false
    for u in s.unicodeScalars {
        if u == " " || u == "\t" || u == "\r" || u == "\n" {
            if !inSpace { out.append(" ") }
            inSpace = true
        } else {
            out.append(u)
            inSpace = false
        }
    }
    return String(out).trimmingCharacters(in: .whitespacesAndNewlines)
}

private func digitRuns(_ s: String) -> Set<String> {
    var runs: Set<String> = []
    var cur = ""
    for u in s.unicodeScalars {
        if u.value >= 48 && u.value <= 57 { cur.unicodeScalars.append(u) } else if !cur.isEmpty { runs.insert(cur); cur = "" }
    }
    if !cur.isEmpty { runs.insert(cur) }
    return runs
}

/// The rewrites that keep everything the original says, by line ID. Never throws.
public func validatePolish(_ lines: [AgendaLine], _ reply: JSONValue?) -> [String: String] {
    var out: [String: String] = [:]
    guard let items = reply?.objectValue?["items"]?.arrayValue else { return out }
    var byId: [String: AgendaLine] = [:]
    for l in lines.prefix(maxPolishLines) { byId[l.id] = l }
    for it in items {
        guard let o = it.objectValue, let id = o["id"]?.stringValue, let raw = o["text"]?.stringValue,
              let line = byId[id], out[id] == nil else { continue }
        let text = collapse(raw)
        let n = text.utf16.count
        if n < minPolishedChars || n > maxPolishedChars { continue }
        if text.contains(where: { "{}<>".contains($0) }) { continue }
        if digitRuns(text) != digitRuns(line.text) { continue }
        let lower = text.lowercased()
        if !line.keep.allSatisfy({ $0.isEmpty || lower.contains($0.lowercased()) }) { continue }
        let before = line.text.lowercased()
        if bannedStems.contains(where: { lower.contains($0) && !before.contains($0) }) { continue }
        out[id] = text
    }
    return out
}
