// Three-valued predicate evaluation (architecture §9.1, MAT-01).
// The rule that protects patients: an unknown fact can never make an inclusion criterion FALSE
// or an exclusion criterion TRUE. Every leaf therefore returns UNKNOWN unless its fact resolves
// to a usable value, and composition follows Kleene logic.
import { addWindow, compareDates, type CivilDate } from './dates';
import { resolveFact, sortFactIds } from './facts';
import {
  isComposite,
  type Facts,
  type LeafPredicate,
  type Predicate,
  type Scalar,
  type Truth,
  type UnknownReason,
} from './types';
import type { Window } from './dates';

export interface Evaluation {
  readonly truth: Truth;
  /** Every fact the predicate reads, in summary order. */
  readonly facts: readonly string[];
  /** Facts that made it UNKNOWN (empty unless truth is UNKNOWN). */
  readonly unknownFacts: readonly string[];
  readonly reasons: readonly UnknownReason[];
}

const REASON_ORDER: readonly UnknownReason[] = [
  'FACT_MISSING',
  'FACT_STALE',
  'FACT_UNDATED',
  'LIST_INCOMPLETE',
  'FACT_INVALID',
  'PREDICATE_INVALID',
  'NOT_JUDGED',
  'JUDGED_UNKNOWN',
];

export function sortReasons(reasons: Iterable<UnknownReason>): UnknownReason[] {
  const set = new Set(reasons);
  return REASON_ORDER.filter((r) => set.has(r));
}

const known = (truth: 'TRUE' | 'FALSE', fact: string): Evaluation => ({
  truth,
  facts: [fact],
  unknownFacts: [],
  reasons: [],
});

const unknownLeaf = (fact: string, reason: UnknownReason): Evaluation => ({
  truth: 'UNKNOWN',
  facts: [fact],
  unknownFacts: reason === 'PREDICATE_INVALID' ? [] : [fact],
  reasons: [reason],
});

const truthOf = (b: boolean): 'TRUE' | 'FALSE' => (b ? 'TRUE' : 'FALSE');

const isScalar = (v: unknown): v is Scalar =>
  typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isWindow(v: unknown): v is Window {
  if (typeof v !== 'object' || v === null) return false;
  const keys = Object.keys(v);
  if (keys.length !== 1) return false;
  const n = (v as Record<string, unknown>)[keys[0] as string];
  return (keys[0] === 'days' || keys[0] === 'months') && Number.isInteger(n) && (n as number) >= 0;
}

function evaluateLeaf(p: LeafPredicate, facts: Facts, now: CivilDate): Evaluation {
  const fact = typeof p.fact === 'string' ? p.fact : '';
  const r = resolveFact(facts, fact, now);
  if (r.state === 'UNKNOWN' && r.reason === 'PREDICATE_INVALID') return unknownLeaf(fact, r.reason);
  const invalid = (): Evaluation => unknownLeaf(fact, 'PREDICATE_INVALID');

  switch (p.op) {
    case 'eq':
    case 'in':
    case 'notIn': {
      const kind = r.def?.kind;
      if (kind !== 'integer' && kind !== 'number' && kind !== 'enum' && kind !== 'boolean') {
        return invalid();
      }
      const values = p.op === 'eq' ? [p.value] : p.value;
      const def = r.def;
      const fits = (v: unknown): boolean =>
        isScalar(v) &&
        (kind === 'boolean'
          ? typeof v === 'boolean'
          : kind === 'enum'
            ? typeof v === 'string' && def !== undefined && def.domain.includes(v)
            : typeof v === 'number');
      if (!Array.isArray(values) || values.length === 0 || !values.every(fits)) return invalid();
      if (r.state !== 'SCALAR')
        return unknownLeaf(fact, r.state === 'UNKNOWN' ? r.reason : 'FACT_INVALID');
      const hit = values.some((v) => v === r.value);
      return known(truthOf(p.op === 'notIn' ? !hit : hit), fact);
    }
    case 'gte':
    case 'lte':
    case 'between': {
      const kind = r.def?.kind;
      if (kind !== 'integer' && kind !== 'number') return invalid();
      if (p.op === 'between') {
        const b = p.value as { min?: unknown; max?: unknown } | null;
        if (typeof b !== 'object' || b === null || !isNumber(b.min) || !isNumber(b.max))
          return invalid();
      } else if (!isNumber(p.value)) {
        return invalid();
      }
      if (r.state !== 'SCALAR')
        return unknownLeaf(fact, r.state === 'UNKNOWN' ? r.reason : 'FACT_INVALID');
      const x = r.value as number;
      if (p.op === 'gte') return known(truthOf(x >= p.value), fact);
      if (p.op === 'lte') return known(truthOf(x <= p.value), fact);
      return known(truthOf(x >= p.value.min && x <= p.value.max), fact);
    }
    case 'exists':
    case 'absent': {
      if (r.def?.kind !== 'set') return invalid();
      if (
        !Array.isArray(p.value) ||
        p.value.length === 0 ||
        !p.value.every((m) => r.def?.domain.includes(m))
      ) {
        return invalid();
      }
      if (r.state !== 'SET')
        return unknownLeaf(fact, r.state === 'UNKNOWN' ? r.reason : 'FACT_INVALID');
      const present = p.value.some((m) => r.members.includes(m));
      // A present member settles both operators. Absence is only provable on a complete list.
      if (present) return known(truthOf(p.op === 'exists'), fact);
      if (!r.complete) return unknownLeaf(fact, 'LIST_INCOMPLETE');
      return known(truthOf(p.op === 'absent'), fact);
    }
    case 'elapsedAtLeast':
    case 'elapsedAtMost':
    case 'withinMonths': {
      if (r.def?.kind !== 'date') return invalid();
      let window: Window;
      if (p.op === 'withinMonths') {
        if (!Number.isInteger(p.value) || p.value < 0) return invalid();
        window = { months: p.value };
      } else {
        if (!isWindow(p.value)) return invalid();
        window = p.value;
      }
      if (r.state !== 'DATE')
        return unknownLeaf(fact, r.state === 'UNKNOWN' ? r.reason : 'FACT_INVALID');
      const boundary = addWindow(r.date, window);
      const atLeast = p.op === 'elapsedAtLeast';
      return known(
        truthOf(atLeast ? compareDates(now, boundary) >= 0 : compareDates(now, boundary) <= 0),
        fact,
      );
    }
    default:
      return invalid();
  }
}

/** Evaluates a predicate in three-valued logic. Malformed predicates are UNKNOWN, never FALSE. */
export function evaluate(p: Predicate, facts: Facts, now: CivilDate): Evaluation {
  if (isComposite(p)) {
    if (!Array.isArray(p.args) || p.args.length === 0) {
      return { truth: 'UNKNOWN', facts: [], unknownFacts: [], reasons: ['PREDICATE_INVALID'] };
    }
    const children = p.args.map((a) => evaluate(a, facts, now));
    const decisive = p.op === 'all' ? 'FALSE' : 'TRUE';
    const factsRead = sortFactIds(children.flatMap((c) => c.facts));
    if (children.some((c) => c.truth === decisive)) {
      return { truth: decisive, facts: factsRead, unknownFacts: [], reasons: [] };
    }
    const unknowns = children.filter((c) => c.truth === 'UNKNOWN');
    if (unknowns.length > 0) {
      return {
        truth: 'UNKNOWN',
        facts: factsRead,
        unknownFacts: sortFactIds(unknowns.flatMap((c) => c.unknownFacts)),
        reasons: sortReasons(unknowns.flatMap((c) => c.reasons)),
      };
    }
    return {
      truth: decisive === 'FALSE' ? 'TRUE' : 'FALSE',
      facts: factsRead,
      unknownFacts: [],
      reasons: [],
    };
  }
  return evaluateLeaf(p, facts, now);
}

/** Every fact a predicate reads, in summary order. */
export function factsOf(p: Predicate): string[] {
  if (isComposite(p)) return sortFactIds((p.args ?? []).flatMap(factsOf));
  return typeof p.fact === 'string' ? [p.fact] : [];
}
