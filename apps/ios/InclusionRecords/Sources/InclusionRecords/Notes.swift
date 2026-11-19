// Pathology Lens, rules half (mirror apps/web/src/records/notes/patterns.ts, checked against
// packages/conformance/records/notes.json): high-precision patterns that find trial facts in
// free-text reports and quote the exact words. A pattern that is not sure says nothing.
import Foundation
import InclusionDomain

private struct Hit { let id: String; let value: JSONValue; let quote: String; var qualifier: String? = nil }
private typealias Rule = @Sendable (String) -> [Hit]

private let POS = Rx("^(?:positive|pos|detected|present|amplified|mutated|mutation detected)")

// HER2 by ASCO/CAP: IHC 0 negative, 1+ low, 2+ needs ISH (negative ⇒ low, positive ⇒ positive),
// 3+ positive. A bare 2+ without ISH stays unknown. An IHC score is a single digit with a "+", or
// a digit right after "IHC"/"score"; never a FISH ratio or copy number ("ratio 1.3", "3.1 signals").
private let NOT_IHC = Rx(#"\b(?:ratio|copy|copies|CEP17|signals?|average)\b"#)

/// A sentence gap that may cross the dot of a decimal number ("ratio 1.3") but not a full stop.
private let GAP = #"(?:[^.\n]|\.(?=\d))"#

private let her2: Rule = { text in
    var out: [Hit] = []
    let ihcPlus = Rx(#"\bHER-?2(?:/neu)?\b([^.\n]{0,40}?)\b([0-3])\s*\+"#)
    let ihcWord = Rx(#"\bHER-?2(?:/neu)?\b([^.\n]{0,55}?)\b(?:IHC|immunohistochemistry)\b\)?(?:\s+score)?\s*[:=]?\s*([0-3])(?![\d+]|\.\d)"#)
    let ish = Rx(#"\b(?:ISH|FISH|SISH|in situ hybridi[sz]ation)\b"# + GAP + #"{0,100}?\b(negative|not amplified|non-?amplified|positive|amplified)\b"#)
    let scores = (ihcPlus.all(text) + ihcWord.all(text))
        .filter { !NOT_IHC.test($0.g(1) ?? "") }
        .enumerated()
        .sorted { ($0.element.range.lowerBound, $0.offset) < ($1.element.range.lowerBound, $1.offset) }
        .map(\.element)
    for m in scores {
        switch Int(m.g(2) ?? "") {
        case 0: out.append(Hit(id: "her2_status", value: "NEGATIVE", quote: m.quote, qualifier: "IHC 0"))
        case 1: out.append(Hit(id: "her2_status", value: "LOW", quote: m.quote, qualifier: "IHC 1+"))
        case 3: out.append(Hit(id: "her2_status", value: "POSITIVE", quote: m.quote, qualifier: "IHC 3+"))
        case 2:
            let after = String(text[m.range.lowerBound...].prefix(200))
            if let i = ish.first(after) {
                let positive = Rx("^(?:positive|amplified)$").test(i.g(1) ?? "")
                out.append(Hit(id: "her2_status", value: .string(positive ? "POSITIVE" : "LOW"),
                               quote: String(after[..<i.range.upperBound]).trimmingCharacters(in: .whitespacesAndNewlines),
                               qualifier: positive ? "IHC 2+/ISH-positive" : "IHC 2+/ISH-negative"))
            }
        default: break
        }
    }
    return out
}

/// A receptor result: an optional comparator and a percent, or a word.
private let receptorValue = #"(?:(<=|>=|<|>|≤|≥)?\s*(\d{1,3})\s*%|(positive|negative|pos|neg)\b)"#

/// "ER" and "PR" are also the emergency room and a partial response. After the bare abbreviation
/// only receptor words may stand before the result ("ER 85%", "PR: negative", "ER (SP1) 90%");
/// "PR, with a 40% decrease" or "the ER with dyspnea; SpO2 88%" are not receptor results.
private let RECEPTOR_GAP =
    Rx(#"^(?:[\s:=(),/-]|\b(?:status|expression|staining|nuclear|IHC|by|is|was|score|clone|SP1|1D5|6F11|EP1|PgR636|16)\b)*$"#)

private struct Receptor { let m: RMatch; let comparator: String?; let pct: Int?; let word: String? }

private func receptorMatches(_ names: String, _ abbreviations: Rx, _ text: String) -> [Receptor] {
    Rx(#"\b("# + names + #")\b([^.\n%<>≤≥]{0,30}?)"# + receptorValue).all(text).compactMap { m in
        if abbreviations.test(m.g(1) ?? ""), !RECEPTOR_GAP.test(m.g(2) ?? "") { return nil }
        return Receptor(m: m, comparator: m.g(3), pct: m.g(4).flatMap { Int($0) }, word: m.g(5))
    }
}

private func below(_ c: String?) -> Bool { c == "<" || c == "<=" || c == "≤" }
private func above(_ c: String?) -> Bool { c == ">" || c == ">=" || c == "≥" }

// ER: <1% negative, 1–10% "ER-low positive" (ASCO/CAP 2020), >10% positive. A bound that
// straddles a cut-off ("<5%", ">=10%") says nothing.
private let er: Rule = { text in
    var out: [Hit] = []
    let l = Rx(#"\b(?:ER|estrogen receptor|oestrogen receptor)[- ]low(?:\s+positive)?\b(?:\s*\(\s*\d{1,2}\s*%\s*\))?"#).first(text)
    if let l { out.append(Hit(id: "er_status", value: "LOW", quote: l.quote)) }
    for r in receptorMatches("estrogen receptor|oestrogen receptor|ER", Rx("^ER$"), text) {
        if let l, l.range.contains(r.m.range.lowerBound) { continue }
        var value: String?
        if let p = r.pct, p <= 100 {
            if below(r.comparator) { value = p <= 1 ? "NEGATIVE" : nil }
            // ">10%" is positive; ">=10%" or ">5%" straddles the 10% cut-off.
            else if above(r.comparator) { value = p > 10 || (p == 10 && r.comparator == ">") ? "POSITIVE" : nil }
            else { value = p < 1 ? "NEGATIVE" : p <= 10 ? "LOW" : "POSITIVE" }
        } else if let w = r.word { value = w.lowercased().hasPrefix("pos") ? "POSITIVE" : "NEGATIVE" }
        if let value { out.append(Hit(id: "er_status", value: .string(value), quote: r.m.quote)) }
    }
    return out
}

// PR: <1% negative, 1% or more positive.
private let pr: Rule = { text in
    receptorMatches("progesterone receptor|PR|PgR", Rx("^(?:PR|PgR)$"), text).compactMap { r in
        var value: String?
        if let p = r.pct, p <= 100 {
            if below(r.comparator) { value = p <= 1 ? "NEGATIVE" : nil }
            else if above(r.comparator) { value = p >= 1 ? "POSITIVE" : nil }
            else { value = p < 1 ? "NEGATIVE" : "POSITIVE" }
        } else if let w = r.word { value = w.lowercased().hasPrefix("pos") ? "POSITIVE" : "NEGATIVE" }
        return value.map { Hit(id: "pr_status", value: .string($0), quote: r.m.quote) }
    }
}

// PD-L1 TPS as a number. "<1%" is recorded as 0; any other bound ("TPS >=50%", "<50%") is not an
// exact value, so it says nothing.
private let pdl1: Rule = { text in
    Rx(#"\bPD-?L1\b[^.\n]{0,40}?\b(?:TPS|tumou?r proportion score)\b[^.\n\d<>≤≥]{0,15}(<=|>=|<|>|≤|≥)?\s*(\d{1,3})\s*%"#).all(text).compactMap { m in
        let comparator = m.g(1)
        let n = m.g(2).flatMap { Int($0) }
        let v = comparator == nil ? n : comparator == "<" && n == 1 ? 0 : nil
        guard let v, (0...100).contains(v) else { return nil }
        return Hit(id: "pdl1_tps_percent", value: .number(Double(v)), quote: m.quote)
    }
}

private func geneResult(_ id: String, _ gene: String, _ positive: String, _ negative: String = "NOT_DETECTED") -> Rule {
    let re = Rx(#"\b"# + gene + #"\b(?:\s+(?:gene|fusion|rearrangement|mutation|status|testing|analysis))*\s*[:\-–]?\s*((?:not\s+detected|negative|no\s+\w+\s+detected|wild[- ]type|absent|detected|positive|present|rearranged|mutated|mutation detected|amplified)\b)"#)
    let neg = Rx(#"not|negative|wild|absent|^no\b"#)
    let rearranged = Rx("rearranged")
    return { text in
        re.all(text).compactMap { m in
            let word = (m.g(1) ?? "").trimmingCharacters(in: .whitespaces)
            let value = neg.test(word) ? negative : (POS.test(word) || rearranged.test(word)) ? positive : nil
            return value.map { Hit(id: id, value: .string($0), quote: m.quote) }
        }
    }
}

private let egfr: Rule = { text in
    [
        (Rx(#"\bEGFR\b[^.\n]{0,40}?\bexon\s*19\s*(?:deletion|del)\b"#), "EXON19_DEL"),
        (Rx(#"\bEGFR\b[^.\n]{0,40}?\bL858R\b"#), "L858R"),
        (Rx(#"\bEGFR\b[^.\n]{0,40}?\bexon\s*20\s*(?:insertion|ins)\b"#), "EXON20_INS"),
        (Rx(#"\b(?:no\s+EGFR\s+mutations?\s+(?:was\s+|were\s+)?detected|EGFR\b[^.\n]{0,20}?\b(?:not detected|negative|wild[- ]type))"#), "NOT_DETECTED"),
    ].compactMap { re, v in re.first(text).map { Hit(id: "egfr_status", value: .string(v), quote: $0.quote) } }
}

private func posNeg(_ id: String, _ pos: String, _ neg: String) -> Rule {
    let p = Rx(pos), n = Rx(neg)
    return { text in
        [p.first(text).map { Hit(id: id, value: "DETECTED", quote: $0.quote) }, n.first(text).map { Hit(id: id, value: "NOT_DETECTED", quote: $0.quote) }].compactMap { $0 }
    }
}

private let kras = posNeg("kras_g12c_status", #"\bKRAS\b[^.\n]{0,20}?\bG12C\b(?![^.\n]{0,20}\bnot detected)"#, #"\bKRAS\b[^.\n]{0,30}?\b(?:not detected|negative|wild[- ]type)\b"#)
private let braf = posNeg("braf_v600e_status", #"\bBRAF\b[^.\n]{0,20}?\bV600E\b(?![^.\n]{0,20}\bnot detected)"#, #"\bBRAF\b[^.\n]{0,30}?\b(?:not detected|negative|wild[- ]type)\b"#)

private let met: Rule = { text in
    let pos = Rx(#"\bMET\b[^.\n]{0,20}?\bexon\s*14\s*(?:skipping)?(?:\s*(?:mutation|alteration))?\b(?![^.\n]{0,20}\bnot detected)"#).first(text)
    let neg = Rx(#"\bMET\b(?:\s+exon\s*14)?[^.\n]{0,20}?\b(?:not detected|negative)\b"#).first(text)
    var out: [Hit] = []
    if let pos, neg == nil { out.append(Hit(id: "met_exon14_status", value: "DETECTED", quote: pos.quote)) }
    if let neg { out.append(Hit(id: "met_exon14_status", value: "NOT_DETECTED", quote: neg.quote)) }
    return out
}

private let brca: Rule = { text in
    var out: [Hit] = []
    if let pos = Rx(#"\bgermline\b[^.\n]{0,40}?\b(BRCA[12])\b[^.\n]{0,30}?\b(?:pathogenic|mutation|variant)\b"#).first(text), !Rx(#"\b(?:no|negative|not)\b"#).test(pos.value) {
        out.append(Hit(id: "germline_brca", value: .string((pos.g(1) ?? "").uppercased()), quote: pos.quote))
    }
    if let neg = Rx(#"\bgermline\b[^.\n]{0,40}?\bBRCA(?:1/2|1 and 2)?\b[^.\n]{0,30}?\b(?:negative|no pathogenic|not detected)\b|\bno\s+(?:pathogenic\s+)?germline\s+BRCA[^.\n]{0,20}"#).first(text) {
        out.append(Hit(id: "germline_brca", value: "NEGATIVE", quote: neg.quote))
    }
    return out
}

private let histology: Rule = { text in
    let out = [
        (Rx(#"\binvasive\s+(?:ductal|duct)\s+carcinoma\b|\binvasive\s+carcinoma\s+of\s+no\s+special\s+type\b"#), "DUCTAL"),
        (Rx(#"\binvasive\s+lobular\s+carcinoma\b"#), "LOBULAR"),
        (Rx(#"\b(?:lung\s+)?adenocarcinoma(?:\s+of\s+the\s+lung)?\b"#), "ADENOCARCINOMA"),
        (Rx(#"\bsquamous\s+cell\s+carcinoma\b"#), "SQUAMOUS"),
        (Rx(#"\blarge\s+cell\s+carcinoma\b"#), "LARGE_CELL"),
    ].compactMap { re, v in re.first(text).map { Hit(id: "histology", value: .string(v), quote: $0.quote) } }
    // Two different histologies in one report is ambiguous: say nothing.
    return Set(out.map { RecordsJSON.text($0.value) }).count == 1 ? Array(out.prefix(1)) : []
}

private let ecog: Rule = { text in
    Rx(#"\bECOG(?:\s+performance\s+status)?(?:\s+(?:score|PS))?\s*(?:of|is|was|[:=])?\s*([0-4])\b"#).all(text).map {
        Hit(id: "ecog", value: .number(Double($0.g(1) ?? "0") ?? 0), quote: $0.quote)
    }
}

private let lvef: Rule = { text in
    Rx(#"\b(?:LVEF|left ventricular ejection fraction|ejection fraction)\b[^.\n\d]{0,20}(\d{2})(?:\s*[-–]\s*\d{2})?\s*%"#).all(text).compactMap { m in
        guard let v = Int(m.g(1) ?? ""), (10...90).contains(v) else { return nil }
        return Hit(id: "lvef_percent", value: .number(Double(v)), quote: m.quote)
    }
}

/// Stage written as I…IV with an optional A/B/C, reduced to facts-onc-1's values.
func stageValue(_ raw: String) -> String {
    let r = raw.uppercased().replacingOccurrences(of: " ", with: "")
    if r.hasPrefix("IV") { return "IV" }
    if r.hasPrefix("III") { return r }
    if r.hasPrefix("II") { return "II" }
    return "I"
}

private let stage: Rule = { text in
    Rx(#"\b(?:clinical\s+|pathologic(?:al)?\s+)?stage\s*[:]?\s*(IV[ABC]?|III[ABC]|II[AB]?|I[AB]?)\b"#).all(text).compactMap { m in
        let v = stageValue(m.g(1) ?? "")
        return v == "III" ? nil : Hit(id: "stage", value: .string(v), quote: m.quote)
    }
}

private let brain: Rule = { text in
    if let none = Rx(#"\bno\s+(?:evidence\s+of\s+)?(?:intracranial|brain)\s+metasta(?:sis|ses|tic disease)\b"#).first(text) {
        return [Hit(id: "brain_mets_status", value: "NONE", quote: none.quote)]
    }
    let active = Rx(#"\b(?:new|enlarging|progressing|untreated)\b[^.\n]{0,30}?\b(?:intracranial|brain|cerebral)\s+(?:metasta\w*|lesions?)\b"#).first(text)
    let noNew = Rx(#"\bno new (?:intracranial )?lesions?\b"#).test(text)
    if let active, !Rx(#"\bno\s+new\b"#).test(active.value), !noNew {
        return [Hit(id: "brain_mets_status", value: "ACTIVE", quote: active.quote)]
    }
    return Rx(#"\btreated\b[^.\n]{0,40}?\bmetasta\w*[^.\n]{0,40}?\bstable\b"#).first(text).map { [Hit(id: "brain_mets_status", value: "TREATED_STABLE", quote: $0.quote)] } ?? []
}

private let measurable: Rule = { text in
    if let no = Rx(#"\b(?:no|non-?)\s*measurable\s+disease\b|\bnon-?measurable\b|\bevaluable(?:,| but) not measurable\b"#).first(text) {
        return [Hit(id: "measurable_disease", value: .bool(false), quote: no.quote)]
    }
    return Rx(#"\bmeasurable disease\b(?:\s+(?:per|by)\s+RECIST(?:\s*(?:v(?:ersion)?\s*)?1\.1)?)?|\btarget lesions?\b(?:\s+per\s+RECIST(?:\s*1\.1)?)?"#).first(text)
        .map { [Hit(id: "measurable_disease", value: .bool(true), quote: $0.quote)] } ?? []
}

private let RULES: [Rule] = [
    measurable, her2, er, pr, pdl1, egfr,
    geneResult("alk_status", "ALK", "REARRANGED"),
    geneResult("ros1_status", "ROS1", "REARRANGED"),
    geneResult("ret_status", "RET", "REARRANGED"),
    geneResult("ntrk_status", "NTRK[123]?", "REARRANGED"),
    geneResult("esr1_status", "ESR1", "MUTATED"),
    geneResult("pik3ca_status", "PIK3CA", "MUTATED"),
    kras, braf, met, brca, histology, ecog, lvef, stage, brain,
]

/// Reads one document with the rules; two values for one fact are both returned (a contradiction).
public func readNote(_ doc: NoteDoc) -> [Candidate] {
    var seen = Set<String>()
    var out: [Candidate] = []
    for rule in RULES {
        for h in rule(doc.text) {
            guard doc.text.contains(h.quote) else { continue } // the quote is always verbatim
            guard seen.insert("\(h.id)=\(RecordsJSON.text(h.value))").inserted else { continue }
            let labLike = h.id == "ecog" || h.id == "lvef_percent"
            out.append(Candidate(id: h.id, value: h.value, method: .DETERMINISTIC,
                                 source: FactSource(document: doc.document, title: doc.title, date: doc.date, quote: h.quote, ref: doc.ref),
                                 observedAt: doc.date != nil && labLike ? doc.date : nil, qualifier: h.qualifier))
        }
    }
    return out
}
