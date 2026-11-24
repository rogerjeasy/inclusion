// Deterministic soft-question settler: a port of apps/web/src/domain/engine/settle.ts, making
// exactly the same decisions (packages/conformance/vectors/settle-*.json keep the three engines
// identical). The simplest soft questions (an ECOG range, a Karnofsky threshold read from ECOG, a
// lab value against a threshold, an age range) are answered by rules, so they never reach a model.
// A wrong "does not apply" hides a trial and a wrong "applies" misleads, so it fails closed: a
// question is settled only when the WHOLE sentence matches a strict template, and only from
// confirmed, fresh facts the question lists. Anything else (a qualifier such as "without
// transfusion", "within 14 days", "per protocol", a condition such as "if age < 16", a unit that
// does not map exactly to the catalog's unit, a negation) returns nil: the model decides.
//
// Units follow facts-onc-1 (packages/schema): anc and platelets in 10^9/L (= 10^3/µL, so a
// platelet value of 80 is 80,000/mm³), hemoglobin in g/dL, creatinine_clearance in mL/min,
// estimated_gfr in mL/min/1.73 m², bilirubin/AST/ALT as multiples of the upper limit of normal,
// lvef_percent in %, age_years in completed years, ecog 0–4.
//
// Logic is three-valued (true, false, cannot tell). "A or B": true when either side is true; false
// only when both are false. "A and B": false when either is false; true only when both are true.
// A disjunct that matches no template ("…, or ECOG 2 with sponsor approval") can only make the
// sentence true through the other side, never false.
//
// The patterns are the TypeScript sources verbatim. `JSRegExp` translates the few constructs whose
// meaning differs between JavaScript and ICU (`\b`, `\s`, `\d`, `.` and `$`), and every offset is
// a UTF-16 offset, as JavaScript's.
import Foundation

private enum Op: String {
    case ge = ">="
    case le = "<="
    case gt = ">"
    case lt = "<"
    case eq = "="
}

private indirect enum Expr {
    case cmp(fact: String, op: Op, value: Double)
    case among(fact: String, values: [Double])
    /// Karnofsky performance status, read from ECOG through `kpsBands`.
    case kps(op: Op, value: Double)
    case all([Expr])
    case any([Expr])
    /// "AST or ALT …", "AST/ALT …": read either way, so settled only when both sides agree.
    case agree([Expr])
    /// A disjunct no template matches.
    case open
}

/// The Karnofsky scores each ECOG grade can correspond to. Published conversion tables disagree by
/// one step (ECOG-ACRIN: 1 ↔ 80–90, 2 ↔ 60–70; others: 1 ↔ 70–80, 2 ↔ 50–60), so each band is the
/// union of both: a KPS question is settled only when every score in the band agrees.
public let kpsBands: [(Double, Double)] = [(90, 100), (70, 90), (50, 70), (30, 50), (10, 30)]

// MARK: - JavaScript regular expressions on ICU

/// A JavaScript (non-unicode, non-multiline) regular expression run by NSRegularExpression.
struct JSRegExp: @unchecked Sendable {
    let re: NSRegularExpression

    init(_ source: String) {
        // The sources are constants; a pattern that does not compile is a programming error.
        re = try! NSRegularExpression(pattern: Self.translate(source))
    }

    private static let wordChar = "[A-Za-z0-9_]"
    private static let wordBoundary =
        "(?:(?<=\(wordChar))(?!\(wordChar))|(?<!\(wordChar))(?=\(wordChar)))"
    /// ECMAScript WhiteSpace and LineTerminator (what `\s` and `trim()` match).
    private static let spaceMembers = #"\t\n\u000B\f\r    -     　﻿"#

    /// Rewrites JavaScript-only meanings into ICU: `\b`, `\d` and `\w` are ASCII, `\s` is ECMAScript
    /// whitespace, `.` excludes only JavaScript's line terminators, and `$` is the end of input.
    static func translate(_ source: String) -> String {
        var out = ""
        var inClass = false
        var it = source.unicodeScalars.makeIterator()
        while let c = it.next() {
            if c == "\\" {
                guard let e = it.next() else {
                    out.unicodeScalars.append(c)
                    break
                }
                switch (e, inClass) {
                case ("b", false): out += wordBoundary
                case ("d", false): out += "[0-9]"
                case ("d", true): out += "0-9"
                case ("w", false): out += wordChar
                case ("w", true): out += "A-Za-z0-9_"
                case ("s", false): out += "[\(spaceMembers)]"
                case ("s", true): out += spaceMembers
                default:
                    out.unicodeScalars.append(c)
                    out.unicodeScalars.append(e)
                }
                continue
            }
            if inClass {
                if c == "]" { inClass = false }
                out.unicodeScalars.append(c)
                continue
            }
            switch c {
            case "[": inClass = true; out += "["
            case ".": out += #"[^\n\r  ]"#
            case "$": out += #"\z"#
            default: out.unicodeScalars.append(c)
            }
        }
        return out
    }

    private static func groups(_ r: NSTextCheckingResult, _ ns: NSString) -> [String?] {
        (0..<r.numberOfRanges).map { i in
            let g = r.range(at: i)
            return g.location == NSNotFound ? nil : ns.substring(with: g)
        }
    }

    /// `exec` from the start: index 0 is the whole match, unmatched groups are nil.
    func exec(_ s: String) -> [String?]? {
        let ns = s as NSString
        return re.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)).map { Self.groups($0, ns) }
    }

    func test(_ s: String) -> Bool {
        re.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil
    }

    /// A sticky (`y`) match at UTF-16 offset `pos`: the matched text, or nil.
    func sticky(_ s: String, at pos: Int) -> String? {
        let ns = s as NSString
        guard pos <= ns.length else { return nil }
        let range = NSRange(location: pos, length: ns.length - pos)
        return re.firstMatch(in: s, options: [.anchored, .withTransparentBounds], range: range)
            .map { ns.substring(with: $0.range) }
    }

    /// `matchAll`: each match's UTF-16 offset, length and groups.
    func matches(_ s: String) -> [(at: Int, length: Int, groups: [String?])] {
        let ns = s as NSString
        return re.matches(in: s, range: NSRange(location: 0, length: ns.length)).map {
            ($0.range.location, $0.range.length, Self.groups($0, ns))
        }
    }

    /// `replace` with the `g` flag.
    func replaceAll(_ s: String, _ template: String) -> String {
        re.stringByReplacingMatches(
            in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: template)
    }

    /// `replace` without the `g` flag: the first match only.
    func replaceFirst(_ s: String, _ template: String) -> String {
        let ns = s as NSString
        guard let m = re.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)) else { return s }
        let replacement = re.replacementString(for: m, in: s, offset: 0, template: template)
        return ns.replacingCharacters(in: m.range, with: replacement)
    }
}

/// `s.slice(from, to)` on UTF-16 offsets.
private func slice(_ s: String, _ from: Int, _ to: Int? = nil) -> String {
    let ns = s as NSString
    let start = min(from, ns.length)
    let end = max(start, min(to ?? ns.length, ns.length))
    return ns.substring(with: NSRange(location: start, length: end - start))
}

/// `s.startsWith(prefix)` by code units.
private func startsWith(_ s: String, _ prefix: String) -> Bool {
    s.utf16.starts(with: prefix.utf16)
}

// MARK: - Evaluation

private struct Ctx {
    let facts: Facts
    let allowed: Set<String>
    let now: CivilDate
}

/// A known numeric value of a fact the question lists, or nil.
private func value(_ ctx: Ctx, _ fact: String) -> Double? {
    guard ctx.allowed.contains(fact) else { return nil }
    if case .scalar(_, .number(let n)) = resolveFact(ctx.facts, fact, ctx.now) { return n }
    return nil
}

private func compare(_ v: Double, _ op: Op, _ t: Double) -> Bool {
    let eq = abs(v - t) <= 1e-9 * max(1, abs(t))
    switch op {
    case .ge: return eq || v > t
    case .le: return eq || v < t
    case .gt: return !eq && v > t
    case .lt: return !eq && v < t
    case .eq: return eq
    }
}

private func evaluate(_ e: Expr, _ ctx: Ctx) -> Bool? {
    switch e {
    case .cmp(let fact, let op, let t):
        guard let v = value(ctx, fact) else { return nil }
        // Ages are completed years: someone who is 18 may be 18.0 or 18.9, so "older than 18" is
        // undecided at exactly 18.
        if fact == "age_years" && op == .gt && v == t { return nil }
        return compare(v, op, t)
    case .among(let fact, let values):
        guard let v = value(ctx, fact) else { return nil }
        return values.contains(v)
    case .kps(let op, let t):
        guard let ecog = value(ctx, "ecog"), ecog == ecog.rounded(.towardZero), ecog >= 0,
              ecog < Double(kpsBands.count), op != .eq
        else { return nil }
        let band = kpsBands[Int(ecog)]
        let lo = compare(band.0, op, t)
        let hi = compare(band.1, op, t)
        return lo == hi ? lo : nil
    case .all(let args):
        let vs = args.map { evaluate($0, ctx) }
        if vs.contains(false) { return false }
        return vs.allSatisfy { $0 == true } ? true : nil
    case .any(let args):
        let vs = args.map { evaluate($0, ctx) }
        if vs.contains(true) { return true }
        return vs.allSatisfy { $0 == false } ? false : nil
    case .agree(let args):
        let vs = args.map { evaluate($0, ctx) }
        if vs.contains(where: { $0 == nil }) { return nil }
        guard let first = vs.first else { return nil }
        return vs.allSatisfy { $0 == first } ? first : nil
    case .open:
        return nil
    }
}

// MARK: - Normalization

private let comparators: [(JSRegExp, String)] = [
    (
        JSRegExp(
            #"\b(?:greater than or equal to|more than or equal to|higher than or equal to|equal to or greater than|equal to or more than|equal to or higher than|not less than|no less than|at least|a minimum of|at or above)\b"#
        ), " >= "
    ),
    (
        JSRegExp(
            #"\b(?:less than or equal to|lower than or equal to|equal to or less than|equal to or lower than|not more than|no more than|not greater than|no greater than|not higher than|no higher than|not exceeding|not to exceed|at most|a maximum of|at or below)\b"#
        ), " <= "
    ),
    (JSRegExp(#"\b(?:greater than|more than|higher than|in excess of|above|over)\b"#), " > "),
    (JSRegExp(#"\b(?:less than|lower than|fewer than|below|under)\b"#), " < "),
]

private let beforeLowercase: [(JSRegExp, String)] = [
    (JSRegExp(#"[   ]"#), " "),
    (JSRegExp(#"[‘’]"#), "'"),
    (JSRegExp("[≤⩽]"), "<="),
    (JSRegExp("[≥⩾]"), ">="),
    (JSRegExp("[×✕]"), "x"),
    (JSRegExp(#"[‐‑–—−]"#), "-"),
    (JSRegExp(#"[µμ]"#), "u"),
    (JSRegExp("⁹"), "^9"),
    (JSRegExp("³"), "^3"),
    (JSRegExp("²"), "2"),
]

private let afterLowercase: [(JSRegExp, String)] = [
    (JSRegExp(#"\bmcl\b"#), "ul"),
    (JSRegExp("=<"), "<="),
    (JSRegExp("=>"), ">="),
]

private let tidy: [(JSRegExp, String)] = [
    (JSRegExp(#"\s*(<=|>=|<|>)\s*"#), " $1 "),
    (JSRegExp(#"(\d)x(?![a-z])"#), "$1 x"),
    (JSRegExp(#"(\d)x(?=uln)"#), "$1 x "),
    (JSRegExp(#"\s+"#), " "),
    (JSRegExp(#"\( "#), "("),
    (JSRegExp(#" \)"#), ")"),
]

private let finalStop = JSRegExp(#"\.$"#)

/// Lower case, one spelling per symbol, comparator words turned into symbols.
private func normalize(_ q: String) -> String {
    var s = q
    for (re, t) in beforeLowercase { s = re.replaceAll(s, t) }
    s = s.lowercased()
    for (re, t) in afterLowercase { s = re.replaceAll(s, t) }
    for (re, sym) in comparators { s = re.replaceAll(s, sym) }
    for (re, t) in tidy { s = re.replaceAll(s, t) }
    return finalStop.replaceFirst(jsTrim(s), "")
}

// MARK: - Lab thresholds

private enum UnitClass {
    case count, hgb, uln, crcl, egfr, pct
}

/// A spelling of a unit and what to divide by to reach the catalog's unit.
private struct Unit {
    let re: JSRegExp
    let div: Double
}

private let unitEnd = #"(?=$|[ )])"#
private func unit(_ src: String, _ div: Double) -> Unit {
    Unit(re: JSRegExp("^(?:\(src))\(unitEnd)"), div: div)
}

private let units: [UnitClass: [Unit]] = [
    // 10^9/L. Superscripts lost in copy ("x 109/L") are still 10^9/L: nothing else reads that way.
    .count: [
        unit(#"x ?10 ?(?:\^|e|\*{1,2})? ?9 ?(?:cells ?)?\/ ?l"#, 1),
        unit(#"(?:x ?10 ?(?:\^|e|\*{1,2})? ?3|k) ?(?:cells ?)?\/ ?(?:ul|mm\^?3|cumm|cu ?mm)"#, 1),
        unit(#"(?:cells ?)?\/ ?(?:ul|mm\^?3|cumm|cu ?mm)"#, 1000),
    ],
    .hgb: [unit(#"g ?\/ ?dl"#, 1), unit(#"g ?\/ ?l"#, 10)],
    .uln: [
        unit(
            #"(?:x|times) (?:the )?(?:institutional )?(?:uln|upper limits? of (?:the )?normal(?: range)?(?: \((?:uln|iuln)\))?)"#,
            1)
    ],
    .crcl: [unit(#"ml ?\/ ?min(?:ute)?(?! ?(?:\/|per) ?1\.73)"#, 1)],
    .egfr: [unit(#"ml ?\/ ?min(?:ute)? ?(?:\/|per) ?1\.73 ?m\^?2"#, 1)],
    .pct: [unit(#"%|percent"#, 1)],
]

private struct Subject {
    let fact: String
    let cls: UnitClass
    /// Sticky: matched at a position.
    let re: JSRegExp
}

private func subject(_ fact: String, _ cls: UnitClass, _ src: String) -> Subject {
    Subject(fact: fact, cls: cls, re: JSRegExp("(?:serum |plasma )?(?:\(src))(?![a-z0-9])"))
}

private let subjects: [Subject] = [
    subject(
        "anc", .count,
        #"(?:absolute neutrophil count|absolute neutrophils|neutrophil count|neutrophils|anc)(?: \(anc\))?"#),
    subject("platelets", .count, #"(?:platelet count|platelets|plt)(?: \(plt\))?"#),
    subject("hemoglobin", .hgb, #"(?:hemoglobin|haemoglobin|hgb|hb)(?: \((?:hgb|hb)\))?"#),
    subject(
        "bilirubin_x_uln", .uln,
        #"(?:total serum bilirubin|total bilirubin|bilirubin)(?: \((?:total|tbili|tbil|bili)\))?"#),
    subject(
        "ast_x_uln", .uln, #"(?:aspartate aminotransferase|aspartate transaminase|ast|sgot)(?: \((?:ast|sgot)\))?"#),
    subject(
        "alt_x_uln", .uln, #"(?:alanine aminotransferase|alanine transaminase|alt|sgpt)(?: \((?:alt|sgpt)\))?"#),
    subject(
        "creatinine_clearance", .crcl,
        #"(?:(?:calculated |estimated )?creatinine clearance|crcl)(?: \(crcl\))?"#),
    subject(
        "estimated_gfr", .egfr, #"(?:estimated glomerular filtration rate|estimated gfr|egfr)(?: \(egfr\))?"#),
    subject("lvef_percent", .pct, #"(?:left ventricular ejection fraction|lvef)(?: \(lvef\))?"#),
]

private let numSource = #"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?|\.\d+)"#
private let commas = JSRegExp(",")

/// JavaScript `Number(s.replace(/,/g, ''))` for the strings `numSource` matches.
private func num(_ s: String) -> Double {
    let t = commas.replaceAll(s, "")
    return t.isEmpty ? 0 : Double(t) ?? .nan
}

/// A unit of `cls` at the start of `s`: its divisor and UTF-16 length.
private func matchUnit(_ s: String, _ cls: UnitClass) -> (div: Double, len: Int)? {
    for u in units[cls] ?? [] {
        if let m = u.re.exec(s), let whole = m[0] { return (u.div, jsLength(whole)) }
    }
    return nil
}

private let thresholdPre = JSRegExp("^(<=|>=|<|>) \(numSource) ?")
private let thresholdBare = JSRegExp("^\(numSource) ?")
private let thresholdPost = JSRegExp(#"^ ?or (more|greater|higher|>|less|lower|fewer|<)(?![a-z])"#)
private let restatement = JSRegExp(#"^\("# + numSource + #" ?(.*)\)$"#)

/// `<op> <number> <unit>` or `<number> <unit> or more|less`, then an optional equal restatement.
private func threshold(_ s: String, _ cls: UnitClass) -> (op: Op, value: Double)? {
    let op: Op
    var n: Double
    let rest: String
    if let pre = thresholdPre.exec(s), let whole = pre[0], let sym = pre[1], let parsed = Op(rawValue: sym) {
        op = parsed
        n = num(pre[2] ?? "")
        let at = jsLength(whole)
        guard let u = matchUnit(slice(s, at), cls) else { return nil }
        n /= u.div
        rest = jsTrim(slice(s, at + u.len))
    } else {
        guard let bare = thresholdBare.exec(s), let whole = bare[0] else { return nil }
        let at = jsLength(whole)
        guard let u = matchUnit(slice(s, at), cls) else { return nil }
        n = num(bare[1] ?? "") / u.div
        guard let post = thresholdPost.exec(slice(s, at + u.len)), let postWhole = post[0] else { return nil }
        op = ["less", "lower", "fewer", "<"].contains(post[1] ?? "") ? .le : .ge
        rest = jsTrim(slice(s, at + u.len + jsLength(postWhole)))
    }
    if rest.utf16.isEmpty { return (op, n) }
    // "100,000/mm3 (100 x 10^9/L)": a restatement in another unit, accepted only when it is equal.
    guard let re = restatement.exec(rest) else { return nil }
    let unitText = re[2] ?? ""
    guard let u = matchUnit(unitText, cls), u.len == jsLength(unitText) else { return nil }
    return compare(num(re[1] ?? "") / u.div, .eq, n) ? (op, n) : nil
}

private let connector = JSRegExp(#"(,? and |,? or |, | ?\/ ?| & )"#)
private let orConnector = JSRegExp(#"or|\/"#)
private let andConnector = JSRegExp("and|&")
private let measureWord = JSRegExp(
    #"^ (?:liver enzyme levels?|liver enzymes|levels?|counts?|values?|concentrations?)(?![a-z])"#)
private let copula = JSRegExp(#"^ (?:are both|is both|are each|both|each|are|is|must be|of|:)(?![a-z])"#)

private func subjectAt(_ s: String, _ pos: Int) -> (Subject, end: Int)? {
    for x in subjects {
        if let m = x.re.sticky(s, at: pos) { return (x, pos + jsLength(m)) }
    }
    return nil
}

/// "ast and alt <= 3 x uln", "both alt and ast are <= 2.5 x institutional uln", "lvef >= 50%".
private func lab(_ s: String, both: Bool) -> Expr? {
    var found: [Subject] = []
    var conns = Set<String>()
    var pos = 0
    while let (subj, end) = subjectAt(s, pos) {
        found.append(subj)
        pos = end
        guard let c = connector.sticky(s, at: pos) else { break }
        let cLen = jsLength(c)
        guard subjectAt(s, pos + cLen) != nil else { break }
        conns.insert(orConnector.test(c) ? "or" : andConnector.test(c) ? "and" : ",")
        pos += cLen
    }
    guard let cls = found.first?.cls else { return nil }
    if conns.contains("and") && conns.contains("or") { return nil }
    if conns.contains(",") && !conns.contains("and") && !conns.contains("or") { return nil }
    if both && (found.count < 2 || !conns.contains("and")) { return nil }
    if found.contains(where: { $0.cls != cls }) { return nil }
    let rest = copula.replaceFirst(measureWord.replaceFirst(slice(s, pos), ""), "")
    guard startsWith(rest, " "), let t = threshold(slice(rest, 1), cls) else { return nil }
    let args = uniqueOrdinal(found.map(\.fact)).map { Expr.cmp(fact: $0, op: t.op, value: t.value) }
    if args.count == 1 { return args[0] }
    return conns.contains("or") ? .agree(args) : .all(args)
}

// MARK: - Performance status

private let ecogRe = JSRegExp(
    #"^(?:eastern cooperative oncology group \(ecog\)|ecog ?\/ ?who|who ?\/ ?ecog|ecog|zubrod)(?: performance status| performance score| ps)?(?: \((?:ecog |who )?ps\))?(?: score| grade)?(?: (?:of|is|=|:))? (.+)$"#
)
private let ecogRange = JSRegExp(#"^(?:from )?([0-5]) ?(?:-|to|through) ?([0-5])(?: \(inclusive\))?$"#)
private let ecogBetween = JSRegExp(#"^between ([0-5]) and ([0-5])(?: \(inclusive\))?$"#)
private let ecogList = JSRegExp(#"^[0-5](?:, [0-5])*,? (?:or|and) [0-5]$"#)
private let ecogPair = JSRegExp(#"^[0-5] ?\/ ?[0-5]$"#)
private let ecogDigit = JSRegExp("[0-5]")
private let ecogCmp = JSRegExp(#"^(<=|>=|<|>) ([0-5])$"#)
private let ecogOrWord = JSRegExp(#"^([0-5]) or (less|lower|better|<|more|greater|higher|worse|>)$"#)
private let ecogOne = JSRegExp(#"^([0-5])$"#)

private func int(_ s: String?) -> Double { Double(s ?? "") ?? .nan }

/// "0-2", "0 to 2", "0, 1, or 2", "<= 1", "2 or less", "1".
private func ecog(_ s: String) -> Expr? {
    guard let m = ecogRe.exec(s) else { return nil }
    let v = m[1] ?? ""
    if let r = ecogRange.exec(v) ?? ecogBetween.exec(v) {
        let lo = int(r[1])
        let hi = int(r[2])
        if lo > hi { return nil }
        return .among(fact: "ecog", values: stride(from: lo, through: hi, by: 1).map { $0 })
    }
    if ecogList.test(v) || ecogPair.test(v) {
        return .among(fact: "ecog", values: ecogDigit.matches(v).map { int($0.groups[0]) })
    }
    if let r = ecogCmp.exec(v), let op = Op(rawValue: r[1] ?? "") {
        return .cmp(fact: "ecog", op: op, value: int(r[2]))
    }
    if let r = ecogOrWord.exec(v) {
        let op: Op = ["less", "lower", "better", "<"].contains(r[2] ?? "") ? .le : .ge
        return .cmp(fact: "ecog", op: op, value: int(r[1]))
    }
    if let r = ecogOne.exec(v) { return .among(fact: "ecog", values: [int(r[1])]) }
    return nil
}

private let kpsRe = JSRegExp(
    #"^(?:karnofsky performance status|karnofsky performance score|karnofsky performance scale|karnofsky score|karnofsky index|karnofsky|kps)(?: \(kps\))?(?: score)?(?: (?:of|is|:))? (.+)$"#
)
private let kpsCmp = JSRegExp(#"^(<=|>=|<|>) (\d{1,3}) ?(?:%|percent)?$"#)
private let kpsOrMore = JSRegExp(#"^(\d{1,3}) ?(?:%|percent)? or (more|greater|higher|better|>)$"#)

/// "kps >= 70%", "karnofsky performance status of 70 or higher". Lansky is never mapped.
private func kps(_ s: String) -> Expr? {
    guard let m = kpsRe.exec(s) else { return nil }
    let v = m[1] ?? ""
    let op: Op
    let n: Double
    if let r = kpsCmp.exec(v), let parsed = Op(rawValue: r[1] ?? "") {
        op = parsed
        n = int(r[2])
    } else if let r = kpsOrMore.exec(v) {
        op = .ge
        n = int(r[1])
    } else {
        return nil
    }
    return n <= 100 ? .kps(op: op, value: n) : nil
}

// MARK: - Age

private let years = #"years?(?: old| of age)?"#
private let agePrefix = JSRegExp("^age (?:is )?")
private let olderThan = JSRegExp(#"\bolder than\b"#)
private let youngerThan = JSRegExp(#"\byounger than\b"#)
private let spaces = JSRegExp(#"\s+"#)
private let ageCmp = JSRegExp(#"^(?:aged )?(<=|>=|<|>) ?(\d{1,3}) "# + years + "$")
private let ageOrOlder = JSRegExp(#"^(?:aged )?(\d{1,3}) "# + years + " or (older|more|greater|>)$")
private let ageOrYounger = JSRegExp(#"^(?:aged )?(\d{1,3}) "# + years + " or (younger|less|<)$")
private let ageRange = JSRegExp(#"^(?:aged )?(\d{1,3}) ?(?:-|to) ?(\d{1,3}) "# + years + "$")
private let ageBetween = JSRegExp(#"^(?:aged )?between (\d{1,3}) and (\d{1,3}) "# + years + "$")
private let ageBetweenAges = JSRegExp(#"^between the ages of (\d{1,3}) and (\d{1,3})(?: "# + years + ")?$")

/// "at least 18 years old", "18 years of age or older", "between 18 and 75 years of age".
private func age(_ s: String) -> Expr? {
    let v = spaces.replaceAll(youngerThan.replaceAll(olderThan.replaceAll(agePrefix.replaceFirst(s, ""), ">"), "<"), " ")
    let cmp = { (op: Op, n: String?) in Expr.cmp(fact: "age_years", op: op, value: int(n)) }
    if let r = ageCmp.exec(v), let op = Op(rawValue: r[1] ?? "") { return cmp(op, r[2]) }
    if let r = ageOrOlder.exec(v) { return cmp(.ge, r[1]) }
    if let r = ageOrYounger.exec(v) { return cmp(.le, r[1]) }
    if let r = ageRange.exec(v) ?? ageBetween.exec(v) ?? ageBetweenAges.exec(v) {
        if int(r[1]) > int(r[2]) { return nil }
        return .all([cmp(.ge, r[1]), cmp(.le, r[2])])
    }
    return nil
}

// MARK: - Sentences

private let possessive = JSRegExp("^(?:the )?patient's ")
private let lead = JSRegExp("^(?:(?:the )?patient )?(has|have|is) ")
private let article = JSRegExp("^(?:an?|the) ")
private let ageLead = JSRegExp("^(?:aged|age) ")

/// One clause: an optional "the patient has/is/'s" lead, then one template.
private func clause(_ s: String, _ ageContext: Bool) -> Expr? {
    var b = possessive.replaceFirst(s, "")
    var ageOk = ageContext
    if let l = lead.exec(b), let whole = l[0] {
        if l[1] == "is" { ageOk = true }
        b = slice(b, jsLength(whole))
    }
    b = article.replaceFirst(b, "")
    if startsWith(b, "both ") { return lab(slice(b, jsLength("both ")), both: true) }
    return ecog(b) ?? kps(b) ?? lab(b, both: false) ?? (ageOk || ageLead.test(b) ? age(b) : nil)
}

private struct Parsed {
    let expr: Expr
    /// Clauses joined by "and" at sentence level (not "AST and ALT").
    let pieces: Int
}

private let andJoin = JSRegExp(",? and ")

/// Clauses joined by "and", every one matching a template.
private func conj(_ s: String, _ ageContext: Bool, _ depth: Int = 0) -> Parsed? {
    if let c = clause(s, ageContext) { return Parsed(expr: c, pieces: 1) }
    if depth > 3 { return nil }
    for m in andJoin.matches(s) {
        guard let left = conj(slice(s, 0, m.at), ageContext, depth + 1) else { continue }
        guard let right = conj(slice(s, m.at + m.length), ageContext, depth + 1) else { continue }
        return Parsed(expr: .all([left.expr, right.expr]), pieces: left.pieces + right.pieces)
    }
    return nil
}

/// Words that may widen a disjunct's scope to the whole sentence, make it stricter than it reads
/// ("or at least 20 where required locally", "or meets the arm-specific modification"), or negate.
private let scope = JSRegExp(
    #"\b(?:where|required|requirements?|locally|local|countr\w*|japan|korea|taiwan|china|region\w*|regulat\w*|laws?|jurisdictions?|arms?|cohorts?|parts?|modif\w*|specific|protocol|amend\w*|no|not|non|without|never|neither|nor|none|unless|except|excluding|absence|absent|lack\w*)\b"#
)
private let punctuation = JSRegExp("[;:?]")
private let parens = JSRegExp("[()]")
private let parensOrComma = JSRegExp("[(),]")
private let andWord = JSRegExp(" and ")

/// Whether text no template matches may stand as one side of "or".
private func openOk(_ t: String, parenthesized: Bool) -> Bool {
    let len = jsLength(t)
    if len == 0 || len > 200 || punctuation.test(t) || scope.test(t) { return false }
    if parenthesized { return !parens.test(t) }
    return !parensOrComma.test(t) && !andWord.test(t)
}

private let patientIs = JSRegExp("^(?:the )?patient is ")
private let parenthesizedOr = JSRegExp(#"^(.+) \(or ([^()]+)\)$"#)
private let orJoin = JSRegExp("(,?) or ")

private func sentence(_ q: String) -> Expr? {
    let s = normalize(q)
    let len = jsLength(s)
    if len == 0 || len > 300 { return nil }
    let ageContext = patientIs.test(s)
    if let whole = conj(s, ageContext) { return whole.expr }

    // "A (or B)": the parenthesis bounds B.
    if let p = parenthesizedOr.exec(s) {
        guard let a = conj(p[1] ?? "", ageContext) else { return nil }
        let b = a.pieces == 1 ? conj(p[2] ?? "", ageContext) : nil
        if let b, b.pieces == 1 { return .any([a.expr, b.expr]) }
        return openOk(p[2] ?? "", parenthesized: true) ? .any([a.expr, .open]) : nil
    }

    // "A, or B" / "A or B". Either side may be text no template matches, but only after a comma
    // ("ECOG of 0 or 1 with no decline" must not read as "ECOG 0, or 1 with no decline"), or when
    // the other side matches a template completely.
    for m in orJoin.matches(s) {
        let comma = m.groups[1] == ","
        let leftText = slice(s, 0, m.at)
        let rightText = slice(s, m.at + m.length)
        let a = conj(leftText, ageContext)
        let b = conj(rightText, ageContext)
        if let a, let b {
            if a.pieces == 1 && b.pieces == 1 { return .any([a.expr, b.expr]) }
            continue
        }
        if let a, comma, openOk(rightText, parenthesized: false) { return .any([a.expr, .open]) }
        if let b, b.pieces == 1, openOk(leftText, parenthesized: false) { return .any([.open, b.expr]) }
    }
    return nil
}

// MARK: - API

/// Settles one soft question by rules: `.applies` or `.doesNotApply` when the sentence matches a
/// strict template and the facts decide it, otherwise nil ("leave it to the model").
/// `factIds` are the facts the question lists; no other fact is ever read.
public func settleSoftQuestion(_ question: String, _ factIds: [String], _ facts: Facts, _ now: String) -> Verdict? {
    guard let day = parseIsoDate(now), let expr = sentence(question) else { return nil }
    switch evaluate(expr, Ctx(facts: facts, allowed: Set(factIds), now: day)) {
    case true?: return .applies
    case false?: return .doesNotApply
    case nil: return nil
    }
}

/// The verdicts rules can settle for questions with no verdict or an Unknown one (a model that
/// could not tell), keyed by qhash. A question shared by several trials reads the union of the
/// facts they list (as the judge does).
public func settleQuestions(
    _ trials: [CriteriaProgram], _ facts: Facts, _ verdicts: Verdicts, _ now: String
) -> Verdicts {
    var order: [String] = []
    var pending: [String: (question: String, facts: [String])] = [:]
    for trial in trials {
        for q in trial.soft {
            // A cached Unknown (a model that couldn't tell) may still be settled by rules.
            if let cached = verdicts[q.qhash], cached != .unknown { continue }
            if pending[q.qhash] != nil {
                pending[q.qhash]?.facts.append(contentsOf: q.facts)
            } else {
                order.append(q.qhash)
                pending[q.qhash] = (q.question, q.facts)
            }
        }
    }
    var out: Verdicts = [:]
    for qhash in order {
        guard let e = pending[qhash] else { continue }
        if let v = settleSoftQuestion(e.question, e.facts, facts, now) { out[qhash] = v }
    }
    return out
}

/// `verdicts` plus every verdict rules can settle; only an Unknown verdict is ever replaced.
public func settleVerdicts(
    _ trials: [CriteriaProgram], _ facts: Facts, _ verdicts: Verdicts, _ now: String
) -> Verdicts {
    verdicts.merging(settleQuestions(trials, facts, verdicts, now)) { _, settled in settled }
}
