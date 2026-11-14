// Classification (architecture §9.2, MAT-04). Deterministic code turns truth values into
// outcomes and outcomes into a group. The model never assigns a group (invariant I3).
// See classify.ts.
package app.inclusion.domain.engine

fun outcomeOf(kind: CriterionKind, truth: Truth): Outcome {
    if (truth == Truth.UNKNOWN) return Outcome.OPEN
    val holds = truth == Truth.TRUE
    return if ((kind == CriterionKind.INCLUSION) == holds) Outcome.PASS else Outcome.FAIL
}

/** Overrides a soft question's truth, for simulations. Returning null keeps the verdict. */
typealias SoftOverride = (SoftQuestion) -> Truth?

data class TrialEvaluation(
    val group: Group,
    val criteria: List<CriterionResult>,
    val reasons: List<String>,
    val openKey: List<String>,
    val openOther: List<String>,
    val notYetChecked: Boolean,
)

private fun softResult(
    q: SoftQuestion,
    facts: Facts,
    verdicts: Verdicts,
    now: CivilDate,
    override: SoftOverride?,
): CriterionResult {
    val overridden = override?.invoke(q)
    val verdict = verdicts[q.qhash]
    val truth =
        overridden
            ?: when (verdict) {
                Verdict.APPLIES -> Truth.TRUE
                Verdict.DOES_NOT_APPLY -> Truth.FALSE
                else -> Truth.UNKNOWN
            }
    val listed = sortFactIds(q.facts)
    return CriterionResult(
        id = q.id,
        source = CriterionSource.SOFT,
        kind = q.kind,
        key = q.key,
        rescreened = false,
        truth = truth,
        outcome = outcomeOf(q.kind, truth),
        facts = listed,
        unknownFacts = if (truth == Truth.UNKNOWN) listed.filter { !isKnown(facts, it, now) } else emptyList(),
        unknownReasons =
            when {
                truth != Truth.UNKNOWN -> emptyList()
                verdict == Verdict.UNKNOWN -> listOf(UnknownReason.JUDGED_UNKNOWN)
                else -> listOf(UnknownReason.NOT_JUDGED)
            },
        span = q.span,
        qhash = q.qhash,
    )
}

/** Evaluates every criterion of one trial and assigns its group. */
fun evaluateTrial(
    trial: CriteriaProgram,
    facts: Facts,
    verdicts: Verdicts,
    now: CivilDate,
    override: SoftOverride? = null,
): TrialEvaluation {
    val criteria = ArrayList<CriterionResult>()
    for (c in trial.hard) {
        val e = evaluate(c.predicate, facts, now)
        criteria +=
            CriterionResult(
                id = c.id,
                source = CriterionSource.HARD,
                kind = c.kind,
                // Re-measured criteria never hold a trial back (§8.2): always non-key.
                key = if (c.rescreened) false else c.key,
                rescreened = c.rescreened,
                truth = e.truth,
                outcome = outcomeOf(c.kind, e.truth),
                facts = e.facts,
                unknownFacts = e.unknownFacts,
                unknownReasons = e.reasons,
                span = c.span,
            )
    }
    for (q in trial.soft) criteria += softResult(q, facts, verdicts, now, override)

    val reasons = criteria.filter { it.outcome == Outcome.FAIL }.map { it.id }
    val open = criteria.filter { it.outcome == Outcome.OPEN }
    val openKey = open.filter { it.key }.map { it.id }
    val openOther = open.filter { !it.key }.map { it.id }
    val group =
        when {
            reasons.isNotEmpty() -> Group.NOT_A_MATCH
            openKey.isNotEmpty() -> Group.NEEDS_CONVERSATION
            else -> Group.POSSIBLE_MATCH
        }
    val notYetChecked = criteria.any { UnknownReason.NOT_JUDGED in it.unknownReasons }
    return TrialEvaluation(group, criteria, reasons, openKey, openOther, notYetChecked)
}
