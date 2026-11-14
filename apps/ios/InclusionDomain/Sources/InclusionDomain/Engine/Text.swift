// Text and number primitives that reproduce JavaScript semantics exactly, so the Swift engine
// agrees with the TypeScript reference byte for byte (ADR-02). Swift's String `==` and `<` use
// Unicode canonical equivalence (U+212A KELVIN SIGN == "K"); JavaScript compares UTF-16 code
// units. Everything that compares engine identifiers or model output goes through these helpers.

/// Ordinal (UTF-16 code unit) comparison, identical to JavaScript's `<` on strings.
public func compareText(_ a: String, _ b: String) -> Int {
    if a.utf16.elementsEqual(b.utf16) { return 0 }
    return a.utf16.lexicographicallyPrecedes(b.utf16) ? -1 : 1
}

/// JavaScript `===` on strings: same code units, no Unicode normalization.
func ordinalEquals(_ a: String, _ b: String) -> Bool {
    a.utf8.elementsEqual(b.utf8)
}

extension Array where Element == String {
    /// JavaScript `Array.prototype.includes` for strings.
    func containsOrdinal(_ s: String) -> Bool {
        contains { ordinalEquals($0, s) }
    }
}

/// Removes duplicates by code units, keeping the first occurrence (JavaScript `new Set(strings)`).
func uniqueOrdinal<S: Sequence>(_ strings: S) -> [String] where S.Element == String {
    var seen = Set<[UInt8]>()
    var out: [String] = []
    for s in strings where seen.insert(Array(s.utf8)).inserted { out.append(s) }
    return out
}

/// JavaScript `String.prototype.length`: UTF-16 code units.
func jsLength(_ s: String) -> Int {
    s.utf16.count
}

/// JavaScript `Math.round`: the closest integer, ties toward +∞, and -0 for negative inputs that
/// round to zero. Computed without `x + 0.5`, which itself rounds (0.49999999999999994).
func jsRound(_ x: Double) -> Double {
    guard x.isFinite else { return x }
    let floor = x.rounded(.down)
    let r = x - floor >= 0.5 ? floor + 1 : floor
    return r == 0 && x.sign == .minus ? -0.0 : r
}

/// The WhiteSpace and LineTerminator code points of ECMAScript, as matched by `trim()` and `\s`.
func isJSWhitespace(_ u: Unicode.Scalar) -> Bool {
    switch u.value {
    case 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A,
         0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
        return true
    default:
        return false
    }
}

/// JavaScript `String.prototype.trim()`.
func jsTrim(_ s: String) -> String {
    let scalars = Array(s.unicodeScalars)
    var start = 0
    var end = scalars.count
    while start < end, isJSWhitespace(scalars[start]) { start += 1 }
    while end > start, isJSWhitespace(scalars[end - 1]) { end -= 1 }
    var out = String.UnicodeScalarView()
    out.append(contentsOf: scalars[start..<end])
    return String(out)
}

/// Floor division (JavaScript `Math.floor(a / b)` for integers), correct for negative `a`.
func floorDiv(_ a: Int, _ b: Int) -> Int {
    let q = a / b
    return (a % b != 0 && (a < 0) != (b < 0)) ? q - 1 : q
}

/// True when every byte is an ASCII digit.
func isASCIIDigits<C: Collection>(_ bytes: C) -> Bool where C.Element == UInt8 {
    bytes.allSatisfy { $0 >= 0x30 && $0 <= 0x39 }
}
