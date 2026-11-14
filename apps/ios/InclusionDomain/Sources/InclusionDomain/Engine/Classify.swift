// Classification (architecture §9.2, MAT-04). Deterministic code turns truth values into
// outcomes and outcomes into a group. The model never assigns a group (invariant I3).

public func outcomeOf(_ kind: CriterionKind, _ truth: Truth) -> Outcome {
    if truth == .unknown { return .open }
    return (kind == .inclusion) == (truth == .true) ? .pass : .fail
}

/// Overrides a soft question's truth, for simulations. Returning nil keeps the verdict.
public typealias SoftOverride = (SoftQuestion) -> Truth?

public struct TrialEvaluation: Sendable, Equatable {
    public let group: MatchGroup
    public let criteria: [CriterionResult]
    public let reasons: [String]
    public let openKey: [String]
    public let openOther: [String]
    public let notYetChecked: Bool
}

private func softResult(
    _ q: SoftQuestion, _ facts: Facts, _ verdicts: Verdicts, _ now: CivilDate, _ override: SoftOverride?
) -> CriterionResult {
    let verdict = verdicts[q.qhash]
    let truth: Truth =
        if let overridden = override?(q) { overridden }
        else if verdict == .applies { .true }
        else if verdict == .doesNotApply { .false }
        else { .unknown }
    let listed = sortFactIds(q.facts)
    return CriterionResult(
        id: q.id, source: .soft, kind: q.kind, key: q.key, rescreened: false, truth: truth,
        outcome: outcomeOf(q.kind, truth), facts: listed,
        unknownFacts: truth == .unknown ? listed.filter { !isKnown(facts, $0, now) } : [],
        unknownReasons: truth != .unknown ? [] : verdict == .unknown ? [.judgedUnknown] : [.notJudged],
        span: q.span, qhash: q.qhash)
}

/// Evaluates every criterion of one trial and assigns its group.
public func evaluateTrial(
    _ trial: CriteriaProgram, _ facts: Facts, _ verdicts: Verdicts, _ now: CivilDate,
    override: SoftOverride? = nil
) -> TrialEvaluation {
    var criteria: [CriterionResult] = []
    for c in trial.hard {
        let e = evaluate(c.predicate, facts, now)
        criteria.append(
            CriterionResult(
                id: c.id, source: .hard, kind: c.kind,
                // Re-measured criteria never hold a trial back (§8.2): always non-key.
                key: c.rescreened ? false : c.key, rescreened: c.rescreened, truth: e.truth,
                outcome: outcomeOf(c.kind, e.truth), facts: e.facts, unknownFacts: e.unknownFacts,
                unknownReasons: e.reasons, span: c.span, qhash: nil))
    }
    for q in trial.soft { criteria.append(softResult(q, facts, verdicts, now, override)) }

    let reasons = criteria.filter { $0.outcome == .fail }.map(\.id)
    let open = criteria.filter { $0.outcome == .open }
    let openKey = open.filter(\.key).map(\.id)
    let openOther = open.filter { !$0.key }.map(\.id)
    let group: MatchGroup =
        !reasons.isEmpty ? .notAMatch : !openKey.isEmpty ? .needsConversation : .possibleMatch
    let notYetChecked = criteria.contains { $0.unknownReasons.contains(.notJudged) }
    return TrialEvaluation(
        group: group, criteria: criteria, reasons: reasons, openKey: openKey, openOther: openOther,
        notYetChecked: notYetChecked)
}
