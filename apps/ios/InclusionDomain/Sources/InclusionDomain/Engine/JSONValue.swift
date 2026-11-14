// A JSON value with JavaScript's data model: one number type (54 and 54.0 are the same value),
// booleans distinct from numbers, objects as unordered maps. It carries untrusted input (fact
// values, malformed predicates, tool-call arguments) into the engine without losing what the
// TypeScript reference would see.

public enum JSONValue: Sendable, Equatable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public subscript(key: String) -> JSONValue? {
        if case .object(let o) = self { return o[key] }
        return nil
    }

    public var stringValue: String? {
        if case .string(let s) = self { return s }
        return nil
    }

    /// A finite number (JavaScript `Number.isFinite`).
    public var finiteNumber: Double? {
        if case .number(let n) = self, n.isFinite { return n }
        return nil
    }

    public var arrayValue: [JSONValue]? {
        if case .array(let a) = self { return a }
        return nil
    }

    public var objectValue: [String: JSONValue]? {
        if case .object(let o) = self { return o }
        return nil
    }

    /// A finite whole number ≥ 0 that fits an `Int` (JavaScript `Number.isInteger(n) && n >= 0`,
    /// limited to the safe-integer range).
    var nonNegativeInteger: Int? {
        guard let n = finiteNumber, n >= 0, n == n.rounded(.towardZero), n <= 9_007_199_254_740_992 else {
            return nil
        }
        return Int(n)
    }
}

// MARK: - Literals (tests and fixtures in code)

extension JSONValue: ExpressibleByNilLiteral, ExpressibleByBooleanLiteral, ExpressibleByIntegerLiteral,
    ExpressibleByFloatLiteral, ExpressibleByStringLiteral, ExpressibleByArrayLiteral,
    ExpressibleByDictionaryLiteral
{
    public init(nilLiteral: ()) { self = .null }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(integerLiteral value: Int) { self = .number(Double(value)) }
    public init(floatLiteral value: Double) { self = .number(value) }
    public init(stringLiteral value: String) { self = .string(value) }
    public init(arrayLiteral elements: JSONValue...) { self = .array(elements) }
    public init(dictionaryLiteral elements: (String, JSONValue)...) {
        var o: [String: JSONValue] = [:]
        for (k, v) in elements { o[k] = v }
        self = .object(o)
    }
}

// MARK: - Codable

private struct AnyKey: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }
    init(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { return nil }
}

extension JSONValue: Codable {
    public init(from decoder: any Decoder) throws {
        if let keyed = try? decoder.container(keyedBy: AnyKey.self) {
            var o: [String: JSONValue] = [:]
            for key in keyed.allKeys { o[key.stringValue] = try keyed.decode(JSONValue.self, forKey: key) }
            self = .object(o)
            return
        }
        if var list = try? decoder.unkeyedContainer() {
            var a: [JSONValue] = []
            while !list.isAtEnd { a.append(try list.decode(JSONValue.self)) }
            self = .array(a)
            return
        }
        let single = try decoder.singleValueContainer()
        if single.decodeNil() {
            self = .null
        } else if let b = try? single.decode(Bool.self) {
            self = .bool(b)
        } else if let n = try? single.decode(Double.self) {
            self = .number(n)
        } else {
            self = .string(try single.decode(String.self))
        }
    }

    public func encode(to encoder: any Encoder) throws {
        switch self {
        case .object(let o):
            var keyed = encoder.container(keyedBy: AnyKey.self)
            for (k, v) in o { try keyed.encode(v, forKey: AnyKey(stringValue: k)) }
        case .array(let a):
            var list = encoder.unkeyedContainer()
            for v in a { try list.encode(v) }
        case .null:
            var single = encoder.singleValueContainer()
            try single.encodeNil()
        case .bool(let b):
            var single = encoder.singleValueContainer()
            try single.encode(b)
        case .number(let n):
            var single = encoder.singleValueContainer()
            try single.encode(n)
        case .string(let s):
            var single = encoder.singleValueContainer()
            try single.encode(s)
        }
    }
}

// MARK: - Strict parser (JavaScript `JSON.parse`)

public struct JSONSyntaxError: Error, Equatable, Sendable {
    /// Byte offset in the UTF-8 input.
    public let offset: Int
}

extension JSONValue {
    /// Parses `text` exactly as JavaScript's `JSON.parse` accepts it (ECMA-404): no comments,
    /// trailing commas, single quotes, NaN or leading zeros; duplicate keys keep the last value.
    /// A lone surrogate escape becomes U+FFFD (Swift strings cannot hold one). Containers nested
    /// deeper than 64 levels are syntax-checked iteratively and kept as `null`, which no caller
    /// inspects that deep, so hostile input cannot exhaust the stack.
    public static func parse(_ text: String) throws(JSONSyntaxError) -> JSONValue {
        var p = JSONParser(bytes: Array(text.utf8))
        p.skipWhitespace()
        let value = try p.parseValue(depth: 0)
        p.skipWhitespace()
        guard p.index == p.bytes.count else { throw JSONSyntaxError(offset: p.index) }
        return value
    }
}

private struct JSONParser {
    static let maxBuildDepth = 64

    let bytes: [UInt8]
    var index = 0

    init(bytes: [UInt8]) { self.bytes = bytes }

    var peek: UInt8? { index < bytes.count ? bytes[index] : nil }

    func fail() -> JSONSyntaxError { JSONSyntaxError(offset: index) }

    mutating func skipWhitespace() {
        while let b = peek, b == 0x20 || b == 0x09 || b == 0x0A || b == 0x0D { index += 1 }
    }

    mutating func expect(_ byte: UInt8) throws(JSONSyntaxError) {
        guard peek == byte else { throw fail() }
        index += 1
    }

    mutating func parseValue(depth: Int) throws(JSONSyntaxError) -> JSONValue {
        guard let b = peek else { throw fail() }
        switch b {
        case UInt8(ascii: "{"), UInt8(ascii: "["):
            if depth >= Self.maxBuildDepth {
                try skipValue()
                return .null
            }
            return b == UInt8(ascii: "{") ? try parseObject(depth: depth) : try parseArray(depth: depth)
        case UInt8(ascii: "\""):
            return .string(try parseString())
        case UInt8(ascii: "t"):
            try literal("true")
            return .bool(true)
        case UInt8(ascii: "f"):
            try literal("false")
            return .bool(false)
        case UInt8(ascii: "n"):
            try literal("null")
            return .null
        default:
            return .number(try parseNumber())
        }
    }

    mutating func parseObject(depth: Int) throws(JSONSyntaxError) -> JSONValue {
        try expect(UInt8(ascii: "{"))
        var o: [String: JSONValue] = [:]
        skipWhitespace()
        if peek == UInt8(ascii: "}") {
            index += 1
            return .object(o)
        }
        while true {
            skipWhitespace()
            let key = try parseString()
            skipWhitespace()
            try expect(UInt8(ascii: ":"))
            skipWhitespace()
            o[key] = try parseValue(depth: depth + 1)
            skipWhitespace()
            if peek == UInt8(ascii: ",") {
                index += 1
                continue
            }
            try expect(UInt8(ascii: "}"))
            return .object(o)
        }
    }

    mutating func parseArray(depth: Int) throws(JSONSyntaxError) -> JSONValue {
        try expect(UInt8(ascii: "["))
        var a: [JSONValue] = []
        skipWhitespace()
        if peek == UInt8(ascii: "]") {
            index += 1
            return .array(a)
        }
        while true {
            skipWhitespace()
            a.append(try parseValue(depth: depth + 1))
            skipWhitespace()
            if peek == UInt8(ascii: ",") {
                index += 1
                continue
            }
            try expect(UInt8(ascii: "]"))
            return .array(a)
        }
    }

    /// Validates one value of any depth without recursion or allocation of nested values.
    mutating func skipValue() throws(JSONSyntaxError) {
        var stack: [UInt8] = []
        while true {
            // Expecting a value.
            skipWhitespace()
            guard let b = peek else { throw fail() }
            switch b {
            case UInt8(ascii: "["):
                index += 1
                skipWhitespace()
                if peek == UInt8(ascii: "]") {
                    index += 1
                } else {
                    stack.append(b)
                    continue
                }
            case UInt8(ascii: "{"):
                index += 1
                skipWhitespace()
                if peek == UInt8(ascii: "}") {
                    index += 1
                } else {
                    _ = try parseString()
                    skipWhitespace()
                    try expect(UInt8(ascii: ":"))
                    stack.append(b)
                    continue
                }
            default:
                _ = try parseValue(depth: Self.maxBuildDepth)
            }
            // After a value: close containers or move to the next element.
            while true {
                guard let top = stack.last else { return }
                skipWhitespace()
                guard let next = peek else { throw fail() }
                if next == UInt8(ascii: ",") {
                    index += 1
                    if top == UInt8(ascii: "{") {
                        skipWhitespace()
                        _ = try parseString()
                        skipWhitespace()
                        try expect(UInt8(ascii: ":"))
                    }
                    break
                }
                let closer = top == UInt8(ascii: "[") ? UInt8(ascii: "]") : UInt8(ascii: "}")
                guard next == closer else { throw fail() }
                index += 1
                stack.removeLast()
            }
        }
    }

    mutating func literal(_ word: StaticString) throws(JSONSyntaxError) {
        let w = word.withUTF8Buffer { Array($0) }
        guard index + w.count <= bytes.count, Array(bytes[index..<index + w.count]) == w else { throw fail() }
        index += w.count
    }

    mutating func parseNumber() throws(JSONSyntaxError) -> Double {
        let start = index
        if peek == UInt8(ascii: "-") { index += 1 }
        guard let first = peek, first >= 0x30 && first <= 0x39 else { throw fail() }
        if first == 0x30 {
            index += 1
        } else {
            while let d = peek, d >= 0x30 && d <= 0x39 { index += 1 }
        }
        if peek == UInt8(ascii: ".") {
            index += 1
            guard let d = peek, d >= 0x30 && d <= 0x39 else { throw fail() }
            while let d = peek, d >= 0x30 && d <= 0x39 { index += 1 }
        }
        if peek == UInt8(ascii: "e") || peek == UInt8(ascii: "E") {
            index += 1
            if peek == UInt8(ascii: "+") || peek == UInt8(ascii: "-") { index += 1 }
            guard let d = peek, d >= 0x30 && d <= 0x39 else { throw fail() }
            while let d = peek, d >= 0x30 && d <= 0x39 { index += 1 }
        }
        let lexeme = String(decoding: bytes[start..<index], as: UTF8.self)
        // Correctly rounded like JavaScript; overflow becomes ±Infinity as in JSON.parse.
        guard let n = Double(lexeme) else { throw JSONSyntaxError(offset: start) }
        return n
    }

    mutating func hex4() throws(JSONSyntaxError) -> UInt32 {
        guard index + 4 <= bytes.count else { throw fail() }
        var v: UInt32 = 0
        for _ in 0..<4 {
            let b = bytes[index]
            let digit: UInt32
            switch b {
            case 0x30...0x39: digit = UInt32(b - 0x30)
            case 0x41...0x46: digit = UInt32(b - 0x41 + 10)
            case 0x61...0x66: digit = UInt32(b - 0x61 + 10)
            default: throw fail()
            }
            v = v * 16 + digit
            index += 1
        }
        return v
    }

    mutating func parseString() throws(JSONSyntaxError) -> String {
        try expect(UInt8(ascii: "\""))
        var out: [UInt8] = []
        while true {
            guard let b = peek else { throw fail() }
            if b == UInt8(ascii: "\"") {
                index += 1
                return String(decoding: out, as: UTF8.self)
            }
            if b < 0x20 { throw fail() }
            if b != UInt8(ascii: "\\") {
                out.append(b)
                index += 1
                continue
            }
            index += 1
            guard let e = peek else { throw fail() }
            index += 1
            switch e {
            case UInt8(ascii: "\""): out.append(0x22)
            case UInt8(ascii: "\\"): out.append(0x5C)
            case UInt8(ascii: "/"): out.append(0x2F)
            case UInt8(ascii: "b"): out.append(0x08)
            case UInt8(ascii: "f"): out.append(0x0C)
            case UInt8(ascii: "n"): out.append(0x0A)
            case UInt8(ascii: "r"): out.append(0x0D)
            case UInt8(ascii: "t"): out.append(0x09)
            case UInt8(ascii: "u"):
                let unit = try hex4()
                var scalar: UInt32 = unit
                if (0xD800...0xDBFF).contains(unit),
                   index + 6 <= bytes.count,
                   bytes[index] == UInt8(ascii: "\\"), bytes[index + 1] == UInt8(ascii: "u")
                {
                    let save = index
                    index += 2
                    let low = try hex4()
                    if (0xDC00...0xDFFF).contains(low) {
                        scalar = 0x10000 + ((unit - 0xD800) << 10) + (low - 0xDC00)
                    } else {
                        index = save
                    }
                }
                let u = Unicode.Scalar(scalar) ?? "\u{FFFD}"
                out.append(contentsOf: String(Character(u)).utf8)
            default:
                throw fail()
            }
        }
    }
}
