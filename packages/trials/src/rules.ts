// Rule-by-rule comparison of two compiled programs. Deterministic, no AI. Three users:
//   - gate G4 (double compilation): how far two independent compile passes of the same record agree;
//   - Amendment Watch (TRI-06): what changed between the published versions of a trial;
//   - the compiler drift monitor (OPS-07): whether the same record still compiles the same way.
// Criterion IDs (h1, s2, ...) are positions, not identities: a recompile renumbers them. Rules are
// matched by what they check, never by ID.
import type {
  CriteriaProgram1,
  HardCriterion,
  SoftQuestion,
} from '@inclusion/schema/generated/ts/criteria-program-1.d.ts';
import { canonicalJson, normalizeQuestion } from './hash.ts';
import { normalizeText } from './text.ts';

type Rules = Pick<CriteriaProgram1, 'hard' | 'soft'>;

const NOT_PREDICATE = new Set(['id', 'kind', 'key', 'span', 'rescreened']);

/** What a hard rule checks: its section and its predicate. ID, span, key and rescreened excluded. */
export function ruleKey(h: HardCriterion): string {
  const predicate = Object.fromEntries(Object.entries(h).filter(([k]) => !NOT_PREDICATE.has(k)));
  return `${h.kind}|${canonicalJson(predicate)}`;
}

/** A short, content-only label for a hard rule: "EXCLUSION brain_mets_status in ["ACTIVE"]". */
export function ruleLabel(h: HardCriterion): string {
  const r = h as unknown as { fact?: string; op: string; value?: unknown; args?: unknown };
  const what = r.fact === undefined ? `${r.op}(…)` : `${r.fact} ${r.op} ${JSON.stringify(r.value)}`;
  return `${h.kind} ${what}`;
}

export interface RuleComparison {
  /** Shared rules over all distinct rules (Jaccard, 0–1); 1 when neither pass has a hard rule. */
  readonly agreement: number;
  readonly shared: number;
  /** Hard rules only the first program has. */
  readonly onlyA: readonly HardCriterion[];
  /** Hard rules only the second program has. */
  readonly onlyB: readonly HardCriterion[];
}

/** Rule-level agreement of the HARD rules (the ones that can rule a person out). */
export function compareRules(a: Pick<Rules, 'hard'>, b: Pick<Rules, 'hard'>): RuleComparison {
  const pool = new Map<string, HardCriterion[]>();
  for (const h of b.hard) pool.set(ruleKey(h), [...(pool.get(ruleKey(h)) ?? []), h]);
  const onlyA: HardCriterion[] = [];
  let shared = 0;
  for (const h of a.hard) {
    const match = pool.get(ruleKey(h));
    if (match !== undefined && match.length > 0) {
      match.shift();
      shared++;
    } else onlyA.push(h);
  }
  const onlyB = [...pool.values()].flat();
  const union = shared + onlyA.length + onlyB.length;
  return { agreement: union === 0 ? 1 : round3(shared / union), shared, onlyA, onlyB };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Whether two programs enroll the same cancers (a scope mismatch can hide a trial entirely). */
export function sameScope(a: Pick<CriteriaProgram1, 'scope'>, b: Pick<CriteriaProgram1, 'scope'>) {
  return canonicalJson([...a.scope].sort()) === canonicalJson([...b.scope].sort());
}

// ---------- rule-by-rule diff (Amendment Watch, drift) ----------

export interface RuleChange {
  /** The criterion's ID in the newer program (ADDED, CHANGED) or the older one (REMOVED). */
  readonly criterionId: string;
  readonly kind: 'ADDED' | 'REMOVED' | 'CHANGED';
  readonly rule: 'HARD' | 'SOFT';
  /** Registry wording in the older program (absent for ADDED). */
  readonly before?: string;
  /** Registry wording in the newer program (absent for REMOVED). */
  readonly after?: string;
}

export interface RuleDiff {
  /** IDs in the NEWER program of criteria that are new or changed (REMOVED ones are only in changes). */
  readonly changed: readonly string[];
  readonly changes: readonly RuleChange[];
}

const MAX_CHANGES = 200;

/** Matches items in three rounds (identical, then paired as changed), keeping order stable. */
function matchItems<T extends { id: string; span: string }>(
  before: readonly T[],
  after: readonly T[],
  same: readonly ((x: T) => string)[],
  pair: (x: T) => string,
  rule: 'HARD' | 'SOFT',
): RuleChange[] {
  let olds = [...before];
  let news = [...after];
  for (const key of same) {
    const pool = new Map<string, T[]>();
    for (const o of olds) pool.set(key(o), [...(pool.get(key(o)) ?? []), o]);
    const unmatched: T[] = [];
    for (const n of news) {
      const m = pool.get(key(n));
      if (m !== undefined && m.length > 0) m.shift();
      else unmatched.push(n);
    }
    olds = [...pool.values()].flat();
    news = unmatched;
  }
  const out: RuleChange[] = [];
  const pool = new Map<string, T[]>();
  for (const o of olds) pool.set(pair(o), [...(pool.get(pair(o)) ?? []), o]);
  for (const n of news) {
    const o = pool.get(pair(n))?.shift();
    out.push(
      o === undefined
        ? { criterionId: n.id, kind: 'ADDED', rule, after: n.span }
        : { criterionId: n.id, kind: 'CHANGED', rule, before: o.span, after: n.span },
    );
  }
  for (const o of [...pool.values()].flat()) {
    out.push({ criterionId: o.id, kind: 'REMOVED', rule, before: o.span });
  }
  return out;
}

const idOrder = (id: string) => Number(id.slice(1));
const order = (a: RuleChange, b: RuleChange) =>
  a.rule === b.rule
    ? idOrder(a.criterionId) - idOrder(b.criterionId) || a.kind.localeCompare(b.kind)
    : a.rule === 'HARD'
      ? -1
      : 1;

const spanKey = (x: { kind: string; span: string }) => `${x.kind}|${normalizeText(x.span)}`;

/**
 * The deterministic rule-by-rule difference between an older and a newer program of one trial.
 * Hard rules match when they check the same thing; a rule on the same fact that now checks
 * something else is CHANGED. Soft questions match on the same question or the same registry
 * wording; one that now asks about the same facts differently is CHANGED.
 */
export function diffRules(before: Rules, after: Rules): RuleDiff {
  const hard = matchItems<HardCriterion>(
    before.hard,
    after.hard,
    [ruleKey],
    (h) => {
      const r = h as unknown as { fact?: string; op: string };
      return `${h.kind}|${r.fact ?? `(${r.op})`}`;
    },
    'HARD',
  );
  const soft = matchItems<SoftQuestion>(
    before.soft,
    after.soft,
    [(q) => `${q.kind}|${normalizeQuestion(q.question)}`, spanKey],
    (q) => `${q.kind}|${[...q.facts].sort().join(',')}`,
    'SOFT',
  );
  const changes = [...hard, ...soft].sort(order).slice(0, MAX_CHANGES);
  const changed = [
    ...new Set(changes.filter((c) => c.kind !== 'REMOVED').map((c) => c.criterionId)),
  ];
  return { changed, changes };
}
