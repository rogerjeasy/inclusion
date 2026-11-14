// Resolving a fact for evaluation: present, well-typed, within bounds and fresh, or unknown
// with a reason. Everything that is not provably usable is unknown (fail closed).

public enum Resolved: Sendable, Equatable {
    case scalar(FactDef, Scalar)
    case date(FactDef, CivilDate)
    /// Members after `implies` closure, in schema order.
    case set(FactDef, members: [String], complete: Bool)
    case unknown(FactDef?, UnknownReason)

    public var def: FactDef? {
        switch self {
        case .scalar(let d, _), .date(let d, _), .set(let d, _, _): d
        case .unknown(let d, _): d
        }
    }
}

private func inBounds(_ def: FactDef, _ n: Double) -> Bool {
    (def.minimum.map { n >= $0 } ?? true) && (def.maximum.map { n <= $0 } ?? true)
}

/// Checks the value's type and domain against the catalog, without freshness.
private func typed(_ def: FactDef, _ input: FactInput) -> Resolved {
    let v = input.value
    let invalid = Resolved.unknown(def, .factInvalid)
    switch def.kind {
    case .integer:
        guard let n = v.finiteNumber, n == n.rounded(.towardZero), inBounds(def, n) else { return invalid }
        return .scalar(def, .number(n))
    case .number:
        guard let n = v.finiteNumber, inBounds(def, n) else { return invalid }
        return .scalar(def, .number(n))
    case .boolean:
        guard case .bool(let b) = v else { return invalid }
        return .scalar(def, .bool(b))
    case .enum:
        guard let s = v.stringValue, def.domain.containsOrdinal(s) else { return invalid }
        return .scalar(def, .string(s))
    case .date:
        guard let date = parseIsoDate(v.stringValue) else { return invalid }
        return .date(def, date)
    case .set:
        guard let items = v.arrayValue else { return invalid }
        let members = items.compactMap(\.stringValue)
        guard members.count == items.count, members.allSatisfy(def.domain.containsOrdinal) else { return invalid }
        return .set(def, members: FactCatalog.expandSet(def.id, members), complete: input.complete)
    }
}

/// Resolves fact `id` as of `now`.
public func resolveFact(_ facts: Facts, _ id: String, _ now: CivilDate) -> Resolved {
    guard let def = FactCatalog.def(id) else { return .unknown(nil, .predicateInvalid) }
    guard let input = facts[id] else { return .unknown(def, .factMissing) }
    let resolved = typed(def, input)
    if case .unknown = resolved { return resolved }
    guard let maxAge = def.maxAgeMonths else { return resolved }
    guard let observed = parseIsoDate(input.observedAt) else { return .unknown(def, .factUndated) }
    if compareDates(observed, now) > 0 { return .unknown(def, .factInvalid) }
    if compareDates(addMonths(observed, maxAge), now) < 0 { return .unknown(def, .factStale) }
    return resolved
}

/// True when the fact resolves to a usable value (a set counts only when confirmed complete).
public func isKnown(_ facts: Facts, _ id: String, _ now: CivilDate) -> Bool {
    switch resolveFact(facts, id, now) {
    case .scalar, .date: true
    case .set(_, _, let complete): complete
    case .unknown: false
    }
}

/// Orders fact IDs by their summary line number; unknown IDs sort last, by name. Duplicates go.
public func sortFactIds<S: Sequence>(_ ids: S) -> [String] where S.Element == String {
    let n = { (id: String) -> Int in FactCatalog.def(id)?.n ?? Int.max }
    return uniqueOrdinal(ids).sorted { a, b in
        let na = n(a)
        let nb = n(b)
        return na != nb ? na < nb : compareText(a, b) < 0
    }
}
