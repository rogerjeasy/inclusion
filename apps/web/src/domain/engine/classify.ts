// Classification (architecture §9.2, MAT-04). Deterministic code turns truth values into
// outcomes and outcomes into a group. The model never assigns a group (invariant I3).
import { evaluate } from './predicates';
import { sortFactIds, isKnown } from './facts';
import type { CivilDate } from './dates';
import type {
  CriteriaProgram,
  CriterionKind,
  CriterionResult,
  Facts,
  Group,
  Outcome,
  SoftQuestion,
  Truth,
  Verdicts,
} from './types';

export function outcomeOf(kind: CriterionKind, truth: Truth): Outcome {
  if (truth === 'UNKNOWN') return 'OPEN';
  const holds = truth === 'TRUE';
  return (kind === 'INCLUSION') === holds ? 'PASS' : 'FAIL';
}

/** Overrides a soft question's truth, for simulations. Returning undefined keeps the verdict. */
export type SoftOverride = (q: SoftQuestion) => Truth | undefined;

export interface TrialEvaluation {
  readonly group: Group;
  readonly criteria: readonly CriterionResult[];
  readonly reasons: readonly string[];
  readonly openKey: readonly string[];
  readonly openOther: readonly string[];
  readonly notYetChecked: boolean;
}

function softResult(
  q: SoftQuestion,
  facts: Facts,
  verdicts: Verdicts,
  now: CivilDate,
  override: SoftOverride | undefined,
): CriterionResult {
  const key = q.key !== false;
  const overridden = override?.(q);
  const verdict = Object.hasOwn(verdicts, q.qhash) ? verdicts[q.qhash] : undefined;
  let truth: Truth;
  if (overridden !== undefined) truth = overridden;
  else if (verdict === 'APPLIES') truth = 'TRUE';
  else if (verdict === 'DOES_NOT_APPLY') truth = 'FALSE';
  else truth = 'UNKNOWN';
  const listed = sortFactIds(q.facts);
  return {
    id: q.id,
    source: 'SOFT',
    kind: q.kind,
    key,
    rescreened: false,
    truth,
    outcome: outcomeOf(q.kind, truth),
    facts: listed,
    unknownFacts: truth === 'UNKNOWN' ? listed.filter((f) => !isKnown(facts, f, now)) : [],
    unknownReasons:
      truth !== 'UNKNOWN' ? [] : verdict === 'UNKNOWN' ? ['JUDGED_UNKNOWN'] : ['NOT_JUDGED'],
    span: q.span,
    qhash: q.qhash,
  };
}

/** Evaluates every criterion of one trial and assigns its group. */
export function evaluateTrial(
  trial: CriteriaProgram,
  facts: Facts,
  verdicts: Verdicts,
  now: CivilDate,
  override?: SoftOverride,
): TrialEvaluation {
  const criteria: CriterionResult[] = [];
  for (const c of trial.hard) {
    const e = evaluate(c, facts, now);
    const rescreened = c.rescreened === true;
    criteria.push({
      id: c.id,
      source: 'HARD',
      kind: c.kind,
      // Re-measured criteria never hold a trial back (§8.2): always non-key.
      key: rescreened ? false : c.key !== false,
      rescreened,
      truth: e.truth,
      outcome: outcomeOf(c.kind, e.truth),
      facts: e.facts,
      unknownFacts: e.unknownFacts,
      unknownReasons: e.reasons,
      span: c.span,
    });
  }
  for (const q of trial.soft) criteria.push(softResult(q, facts, verdicts, now, override));

  const reasons = criteria.filter((c) => c.outcome === 'FAIL').map((c) => c.id);
  const open = criteria.filter((c) => c.outcome === 'OPEN');
  const openKey = open.filter((c) => c.key).map((c) => c.id);
  const openOther = open.filter((c) => !c.key).map((c) => c.id);
  const group: Group =
    reasons.length > 0
      ? 'NOT_A_MATCH'
      : openKey.length > 0
        ? 'NEEDS_CONVERSATION'
        : 'POSSIBLE_MATCH';
  const notYetChecked = criteria.some((c) => c.unknownReasons.includes('NOT_JUDGED'));
  return { group, criteria, reasons, openKey, openOther, notYetChecked };
}
