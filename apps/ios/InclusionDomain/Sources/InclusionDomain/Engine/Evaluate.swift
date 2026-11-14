// Three-valued predicate evaluation (architecture §9.1, MAT-01).
// The rule that protects patients: an unknown fact can never make an inclusion criterion FALSE
// or an exclusion criterion TRUE. Every leaf returns UNKNOWN unless its fact resolves to a
// usable value, and composition follows Kleene logic.

public struct Evaluation: Sendable, Equatable {
    public let truth: Truth
    /// Every fact the predicate reads, in summary order.
    public let facts: [String]
    /// Facts that made it UNKNOWN (empty unless truth is UNKNOWN).
    public let unknownFacts: [String]
    public let reasons: [UnknownReason]
}

/// Reasons deduplicated, in reporting order.
func sortReasons<S: Sequence>(_ reasons: S) -> [UnknownReason] where S.Element == UnknownReason {
    let set = Set(reasons)
    return UnknownReason.allCases.filter(set.contains)
}

private func known(_ holds: Bool, _ fact: String) -> Evaluation {
    Evaluation(truth: holds ? .true : .false, facts: [fact], unknownFacts: [], reasons: [])
}

private func unknownLeaf(_ fact: String, _ reason: UnknownReason) -> Evaluation {
    Evaluation(
        truth: .unknown, facts: [fact], unknownFacts: reason == .predicateInvalid ? [] : [fact], reasons: [reason])
}

/// The unknown result of a well-formed leaf whose fact is not in the required state.
private func notUsable(_ fact: String, _ r: Resolved) -> Evaluation {
    if case .unknown(_, let reason) = r { return unknownLeaf(fact, reason) }
    return unknownLeaf(fact, .factInvalid)
}

private func isScalarKind(_ kind: FactKind) -> Bool {
    kind == .integer || kind == .number || kind == .enum || kind == .boolean
}

private func evaluateMembership(
    _ values: [Scalar], negate: Bool, fact: String, def: FactDef, r: Resolved
) -> Evaluation {
    guard isScalarKind(def.kind), !values.isEmpty else { return unknownLeaf(fact, .predicateInvalid) }
    let fits = values.allSatisfy { v in
        switch (def.kind, v) {
        case (.boolean, .bool): true
        case (.enum, .string(let s)): def.domain.containsOrdinal(s)
        case (.integer, .number), (.number, .number): true
        default: false
        }
    }
    guard fits else { return unknownLeaf(fact, .predicateInvalid) }
    guard case .scalar(_, let x) = r else { return notUsable(fact, r) }
    let hit = values.contains(x)
    return known(negate ? !hit : hit, fact)
}

private func evaluateNumeric(_ test: (Double) -> Bool, fact: String, def: FactDef, r: Resolved) -> Evaluation {
    guard def.kind == .integer || def.kind == .number else { return unknownLeaf(fact, .predicateInvalid) }
    guard case .scalar(_, .number(let x)) = r else { return notUsable(fact, r) }
    return known(test(x), fact)
}

private func evaluateSet(_ members: [String], exists: Bool, fact: String, def: FactDef, r: Resolved) -> Evaluation {
    guard def.kind == .set, !members.isEmpty, members.allSatisfy(def.domain.containsOrdinal) else {
        return unknownLeaf(fact, .predicateInvalid)
    }
    guard case .set(_, let present, let complete) = r else { return notUsable(fact, r) }
    // A present member settles both operators. Absence is only provable on a complete list.
    if members.contains(where: present.containsOrdinal) { return known(exists, fact) }
    if !complete { return unknownLeaf(fact, .listIncomplete) }
    return known(!exists, fact)
}

private func evaluateElapsed(
    _ window: TimeWindow, atLeast: Bool, fact: String, def: FactDef, r: Resolved, now: CivilDate
) -> Evaluation {
    guard def.kind == .date else { return unknownLeaf(fact, .predicateInvalid) }
    guard case .date(_, let date) = r else { return notUsable(fact, r) }
    let boundary = addWindow(date, window)
    let c = compareDates(now, boundary)
    return known(atLeast ? c >= 0 : c <= 0, fact)
}

private func evaluateLeaf(_ p: CriteriaPredicate, _ facts: Facts, _ now: CivilDate) -> Evaluation {
    let fact = p.fact ?? ""
    let r = resolveFact(facts, fact, now)
    guard let def = r.def else { return unknownLeaf(fact, .predicateInvalid) }
    switch p {
    case .eq(_, let v): return evaluateMembership([v], negate: false, fact: fact, def: def, r: r)
    case .in(_, let vs): return evaluateMembership(vs, negate: false, fact: fact, def: def, r: r)
    case .notIn(_, let vs): return evaluateMembership(vs, negate: true, fact: fact, def: def, r: r)
    case .gte(_, let t): return evaluateNumeric({ $0 >= t }, fact: fact, def: def, r: r)
    case .lte(_, let t): return evaluateNumeric({ $0 <= t }, fact: fact, def: def, r: r)
    case .between(_, let lo, let hi): return evaluateNumeric({ $0 >= lo && $0 <= hi }, fact: fact, def: def, r: r)
    case .exists(_, let ms): return evaluateSet(ms, exists: true, fact: fact, def: def, r: r)
    case .absent(_, let ms): return evaluateSet(ms, exists: false, fact: fact, def: def, r: r)
    case .elapsedAtLeast(_, let w): return evaluateElapsed(w, atLeast: true, fact: fact, def: def, r: r, now: now)
    case .elapsedAtMost(_, let w): return evaluateElapsed(w, atLeast: false, fact: fact, def: def, r: r, now: now)
    case .withinMonths(_, let n): return evaluateElapsed(.months(n), atLeast: false, fact: fact, def: def, r: r, now: now)
    case .malformed, .all, .any: return unknownLeaf(fact, .predicateInvalid)
    }
}

/// Evaluates a predicate in three-valued logic. Malformed predicates are UNKNOWN, never FALSE.
public func evaluate(_ p: CriteriaPredicate, _ facts: Facts, _ now: CivilDate) -> Evaluation {
    let args: [CriteriaPredicate]
    let decisive: Truth
    switch p {
    case .all(let a): (args, decisive) = (a, .false)
    case .any(let a): (args, decisive) = (a, .true)
    default: return evaluateLeaf(p, facts, now)
    }
    if args.isEmpty {
        return Evaluation(truth: .unknown, facts: [], unknownFacts: [], reasons: [.predicateInvalid])
    }
    let children = args.map { evaluate($0, facts, now) }
    let factsRead = sortFactIds(children.flatMap(\.facts))
    if children.contains(where: { $0.truth == decisive }) {
        return Evaluation(truth: decisive, facts: factsRead, unknownFacts: [], reasons: [])
    }
    let unknowns = children.filter { $0.truth == .unknown }
    if !unknowns.isEmpty {
        return Evaluation(
            truth: .unknown, facts: factsRead,
            unknownFacts: sortFactIds(unknowns.flatMap(\.unknownFacts)),
            reasons: sortReasons(unknowns.flatMap(\.reasons)))
    }
    return Evaluation(truth: decisive == .false ? .true : .false, facts: factsRead, unknownFacts: [], reasons: [])
}

/// Every fact a predicate reads, in summary order.
public func factsOf(_ p: CriteriaPredicate) -> [String] {
    switch p {
    case .all(let args), .any(let args): sortFactIds(args.flatMap(factsOf))
    default: p.fact.map { [$0] } ?? []
    }
}
