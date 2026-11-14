// predicates-1 as a recursive enum keyed by `op`.
//
// Decoding never fails: a shape the TypeScript reference would reject at evaluation time
// becomes `.malformed`, which always evaluates as UNKNOWN with PREDICATE_INVALID, so one bad
// criterion cannot drop a whole trial. A well-shaped leaf can still be invalid for its fact
// (an unknown fact ID, `gte` on an enum, a value outside the domain): those checks need the
// catalog and run in `evaluate`, in the same order as the TypeScript engine.

public indirect enum CriteriaPredicate: Sendable, Equatable {
    case eq(fact: String, value: Scalar)
    case `in`(fact: String, values: [Scalar])
    case notIn(fact: String, values: [Scalar])
    case gte(fact: String, value: Double)
    case lte(fact: String, value: Double)
    case between(fact: String, min: Double, max: Double)
    case exists(fact: String, members: [String])
    case absent(fact: String, members: [String])
    case elapsedAtLeast(fact: String, window: TimeWindow)
    case elapsedAtMost(fact: String, window: TimeWindow)
    case withinMonths(fact: String, months: Int)
    /// Kleene AND. Empty (or a non-array `args`) is invalid.
    case all([CriteriaPredicate])
    /// Kleene OR. Empty (or a non-array `args`) is invalid.
    case any([CriteriaPredicate])
    /// A leaf whose op or value does not have a predicates-1 shape. `fact` is kept when it is a
    /// string, because the Evidence Trail still lists it.
    case malformed(op: String?, fact: String?)

    /// The predicates-1 operator name.
    public var op: String? {
        switch self {
        case .eq: "eq"
        case .in: "in"
        case .notIn: "notIn"
        case .gte: "gte"
        case .lte: "lte"
        case .between: "between"
        case .exists: "exists"
        case .absent: "absent"
        case .elapsedAtLeast: "elapsedAtLeast"
        case .elapsedAtMost: "elapsedAtMost"
        case .withinMonths: "withinMonths"
        case .all: "all"
        case .any: "any"
        case .malformed(let op, _): op
        }
    }

    /// The fact a leaf reads; nil for composites and for a leaf without a string `fact`.
    public var fact: String? {
        switch self {
        case .eq(let f, _), .in(let f, _), .notIn(let f, _), .gte(let f, _), .lte(let f, _),
             .between(let f, _, _), .exists(let f, _), .absent(let f, _), .elapsedAtLeast(let f, _),
             .elapsedAtMost(let f, _), .withinMonths(let f, _):
            f
        case .malformed(_, let f):
            f
        case .all, .any:
            nil
        }
    }

    /// Builds a predicate from its JSON form. Never fails; see the type's documentation.
    public init(json: JSONValue) {
        guard case .object(let o) = json else {
            self = .malformed(op: nil, fact: nil)
            return
        }
        let op = o["op"]?.stringValue
        if op == "all" || op == "any" {
            let args = (o["args"]?.arrayValue ?? []).map(CriteriaPredicate.init(json:))
            self = op == "all" ? .all(args) : .any(args)
            return
        }
        guard let op, let fact = o["fact"]?.stringValue else {
            self = .malformed(op: op, fact: o["fact"]?.stringValue)
            return
        }
        let value = o["value"] ?? .null
        let parsed: CriteriaPredicate? =
            switch op {
            case "eq": Scalar(json: value).map { .eq(fact: fact, value: $0) }
            case "in": Self.scalars(value).map { .in(fact: fact, values: $0) }
            case "notIn": Self.scalars(value).map { .notIn(fact: fact, values: $0) }
            case "gte": value.finiteNumber.map { .gte(fact: fact, value: $0) }
            case "lte": value.finiteNumber.map { .lte(fact: fact, value: $0) }
            case "between": Self.bounds(value).map { .between(fact: fact, min: $0.min, max: $0.max) }
            case "exists": Self.strings(value).map { .exists(fact: fact, members: $0) }
            case "absent": Self.strings(value).map { .absent(fact: fact, members: $0) }
            case "elapsedAtLeast": Self.window(value).map { .elapsedAtLeast(fact: fact, window: $0) }
            case "elapsedAtMost": Self.window(value).map { .elapsedAtMost(fact: fact, window: $0) }
            case "withinMonths": value.nonNegativeInteger.map { .withinMonths(fact: fact, months: $0) }
            default: nil
            }
        self = parsed ?? .malformed(op: op, fact: fact)
    }

    private static func scalars(_ v: JSONValue) -> [Scalar]? {
        guard let a = v.arrayValue else { return nil }
        let out = a.compactMap(Scalar.init(json:))
        return out.count == a.count ? out : nil
    }

    private static func strings(_ v: JSONValue) -> [String]? {
        guard let a = v.arrayValue else { return nil }
        let out = a.compactMap(\.stringValue)
        return out.count == a.count ? out : nil
    }

    /// An object with numeric `min` and `max` (other keys are ignored, as in TypeScript).
    private static func bounds(_ v: JSONValue) -> (min: Double, max: Double)? {
        guard case .object = v, let lo = v["min"]?.finiteNumber, let hi = v["max"]?.finiteNumber else { return nil }
        return (lo, hi)
    }

    /// Exactly one key, `days` or `months`, holding a whole number ≥ 0.
    private static func window(_ v: JSONValue) -> TimeWindow? {
        guard let o = v.objectValue, o.count == 1, let (key, n) = o.first, let count = n.nonNegativeInteger else {
            return nil
        }
        switch key {
        case "days": return .days(count)
        case "months": return .months(count)
        default: return nil
        }
    }
}

extension CriteriaPredicate: Decodable {
    public init(from decoder: any Decoder) throws {
        self.init(json: try JSONValue(from: decoder))
    }
}
