// The de-identified facts summary (architecture §5.3): the only patient-derived input the judge
// ever sees. One line per facts-onc-1 fact in fixed order, `F{n} {name}={value}`, with an
// optional qualifier from a closed list. No names, identifiers, free text, calendar dates,
// ZIP, radius, facility names or trial IDs: dates become whole months since the date.

public let unknownValue = "UNKNOWN"
/// Target for any realistic patient (§5.3), by the conservative estimate below.
public let summaryTokenBudget = 600
/// Hard ceiling for the theoretical maximum (every fact known, every list full).
public let summaryTokenCeiling = 800

/// Decimal with at most 4 fractional digits, trailing zeros removed; identical on every platform.
/// Integers print as JavaScript `String(n)`; other values follow `n.toFixed(4)` on the exact
/// binary value, ties to the larger magnitude (so 1.03125 gives "1.0313", unlike C's "%.4f").
public func formatNumber(_ n: Double) -> String {
    if n.isNaN { return "NaN" }
    if n.isInfinite { return n < 0 ? "-Infinity" : "Infinity" }
    let magnitude = abs(n)
    // Every double ≥ 2^53 is an integer; JavaScript prints those ≥ 1e21 in exponent form.
    if magnitude >= 1e21 { return n.description }
    let sign = n < 0 ? "-" : ""
    if n == n.rounded(.towardZero) {
        return n == 0 ? "0" : sign + shortestWholeDigits(magnitude)
    }
    var digits = String(fixedPoint4(magnitude))
    if digits.count < 5 { digits = String(repeating: "0", count: 5 - digits.count) + digits }
    let split = digits.index(digits.endIndex, offsetBy: -4)
    var fixed = sign + digits[..<split] + "." + digits[split...]
    while fixed.hasSuffix("0") { fixed.removeLast() }
    if fixed.hasSuffix(".") { fixed.removeLast() }
    return fixed == "-0" ? "0" : fixed
}

/// JavaScript `String(x)` for a whole 0 < x < 1e21: the shortest round-trip digits, padded with
/// zeros (2^60 prints as "1152921504606847000", not its exact value). Swift's `description` uses
/// the same shortest-digits rule; only its notation differs ("1.152921504606847e+18", "54.0").
private func shortestWholeDigits(_ x: Double) -> String {
    let text = x.description
    let parts = text.split(separator: "e", maxSplits: 1)
    let exponent = parts.count == 2 ? Int(parts[1]) ?? 0 : 0
    let mantissa = parts[0].split(separator: ".", maxSplits: 1, omittingEmptySubsequences: false)
    let whole = String(mantissa[0])
    let digits = whole + (mantissa.count == 2 ? String(mantissa[1]) : "")
    let point = whole.count + exponent
    let integer =
        point <= digits.count
        ? String(digits.prefix(point)) : digits + String(repeating: "0", count: point - digits.count)
    let trimmed = integer.drop { $0 == "0" }
    return trimmed.isEmpty ? "0" : String(trimmed)
}

/// round-half-up(x × 10⁴) for 0 < x < 1e21, computed exactly on x's binary value.
private func fixedPoint4(_ x: Double) -> UInt128 {
    let (significand, exponent) = decompose(x)
    let scaled = significand * 10_000  // < 2^67
    if exponent >= 0 { return scaled << UInt128(exponent) }
    let shift = -exponent
    if shift > 68 { return 0 }  // x × 10⁴ < 0.5
    let quotient = scaled >> UInt128(shift)
    let remainder = scaled - (quotient << UInt128(shift))
    let half = UInt128(1) << UInt128(shift - 1)
    return remainder >= half ? quotient + 1 : quotient
}

/// x = significand × 2^exponent with an integer significand < 2^53.
private func decompose(_ x: Double) -> (UInt128, Int) {
    let bits = x.bitPattern
    let biased = Int((bits >> 52) & 0x7FF)
    let fraction = bits & ((1 << 52) - 1)
    if biased == 0 { return (UInt128(fraction), -1074) }
    return (UInt128(fraction | (1 << 52)), biased - 1075)
}

/// Conservative token estimate: about 3 bytes per token for identifier-heavy text.
public func estimateTokens(_ text: String) -> Int {
    (text.utf8.count + 2) / 3
}

private func plural(_ n: Int, _ unit: String) -> String {
    "\(n) \(unit)\(n == 1 ? "" : "s")"
}

/// Builds the summary from confirmed facts. The returned value is the only way to obtain a
/// `DeidentifiedSummary`; the text is byte-for-byte what the privacy preview shows (PRV-02).
public func summarize(_ facts: Facts, _ nowIso: String) throws(EngineInputError) -> DeidentifiedSummary {
    let now = try requireDate(nowIso)
    var lines: [SummaryLine] = []
    for def in FactCatalog.ordered {
        let label = "F\(def.n)"
        let name = def.deidName ?? def.id
        let input = facts[def.id]
        var value: String?
        var notes: [String] = []

        switch resolveFact(facts, def.id, now) {
        case .scalar(_, let scalar):
            switch scalar {
            case .bool(let b): value = b ? "YES" : "NO"
            case .number(let n): value = formatNumber(n)
            case .string(let s): value = s
            }
            if let q = input?.qualifier, def.qualifiers.containsOrdinal(q) { notes.append(q) }
            if def.maxAgeMonths != nil, let observed = parseIsoDate(input?.observedAt) {
                let age = wholeMonthsBetween(observed, now)
                if age >= 1 { notes.append("\(plural(age, "month")) old") }
            }
        case .date(_, let date):
            let months = wholeMonthsBetween(date, now)
            value = months >= 0 ? String(months) : nil
        case .set(_, let members, let complete):
            if !members.isEmpty {
                value = members.joined(separator: ",")
                if !complete { notes.append("incomplete list") }
            } else if complete {
                value = "NONE"
            }
        case .unknown:
            break
        }

        let shown = value ?? unknownValue
        let suffix = value != nil && !notes.isEmpty ? " (\(notes.joined(separator: "; ")))" : ""
        lines.append(
            SummaryLine(label: label, factId: def.id, unknown: value == nil, text: "\(label) \(name)=\(shown)\(suffix)"))
    }
    return DeidentifiedSummary(lines: lines)
}
