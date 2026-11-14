// Resolving a fact for evaluation: present, well-typed, within bounds and fresh, or unknown
// with a reason. Everything that is not provably usable is unknown (fail closed).
import { expandSet, factDef, FACTS, type FactDef } from './catalog';
import { addMonths, compareDates, parseIsoDate, type CivilDate } from './dates';
import type { FactInput, Facts, Scalar, UnknownReason } from './types';

export type Resolved =
  | { readonly state: 'SCALAR'; readonly def: FactDef; readonly value: Scalar }
  | { readonly state: 'DATE'; readonly def: FactDef; readonly date: CivilDate }
  | {
      readonly state: 'SET';
      readonly def: FactDef;
      /** Members after `implies` closure, in schema order. */
      readonly members: readonly string[];
      readonly complete: boolean;
    }
  | {
      readonly state: 'UNKNOWN';
      readonly def: FactDef | undefined;
      readonly reason: UnknownReason;
    };

const unknown = (def: FactDef | undefined, reason: UnknownReason): Resolved => ({
  state: 'UNKNOWN',
  def,
  reason,
});

function inBounds(def: FactDef, n: number): boolean {
  return (def.minimum === null || n >= def.minimum) && (def.maximum === null || n <= def.maximum);
}

/** Checks the value's type and domain against the catalog, without freshness. */
function typed(def: FactDef, input: FactInput): Resolved {
  const v = input.value;
  switch (def.kind) {
    case 'integer':
      return typeof v === 'number' && Number.isInteger(v) && inBounds(def, v)
        ? { state: 'SCALAR', def, value: v }
        : unknown(def, 'FACT_INVALID');
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) && inBounds(def, v)
        ? { state: 'SCALAR', def, value: v }
        : unknown(def, 'FACT_INVALID');
    case 'boolean':
      return typeof v === 'boolean'
        ? { state: 'SCALAR', def, value: v }
        : unknown(def, 'FACT_INVALID');
    case 'enum':
      return typeof v === 'string' && def.domain.includes(v)
        ? { state: 'SCALAR', def, value: v }
        : unknown(def, 'FACT_INVALID');
    case 'date': {
      const date = parseIsoDate(v);
      return date ? { state: 'DATE', def, date } : unknown(def, 'FACT_INVALID');
    }
    case 'set': {
      if (!Array.isArray(v) || !v.every((m) => typeof m === 'string' && def.domain.includes(m))) {
        return unknown(def, 'FACT_INVALID');
      }
      return {
        state: 'SET',
        def,
        members: expandSet(def.id, v as readonly string[]),
        complete: input.complete === true,
      };
    }
  }
}

/** Resolves fact `id` as of `now`. */
export function resolveFact(facts: Facts, id: string, now: CivilDate): Resolved {
  const def = factDef(id);
  if (!def) return unknown(undefined, 'PREDICATE_INVALID');
  const input = Object.hasOwn(facts, id) ? facts[id] : undefined;
  if (input === undefined || input === null || typeof input !== 'object') {
    return unknown(def, 'FACT_MISSING');
  }
  const resolved = typed(def, input);
  if (resolved.state === 'UNKNOWN' || def.maxAgeMonths === null) return resolved;
  const observed = parseIsoDate(input.observedAt);
  if (!observed) return unknown(def, 'FACT_UNDATED');
  if (compareDates(observed, now) > 0) return unknown(def, 'FACT_INVALID');
  if (compareDates(addMonths(observed, def.maxAgeMonths), now) < 0)
    return unknown(def, 'FACT_STALE');
  return resolved;
}

/** True when the fact resolves to a usable value (a set counts only when confirmed complete). */
export function isKnown(facts: Facts, id: string, now: CivilDate): boolean {
  const r = resolveFact(facts, id, now);
  return r.state === 'SCALAR' || r.state === 'DATE' || (r.state === 'SET' && r.complete);
}

/** Orders fact IDs by their summary line number; unknown IDs sort last, by name. */
export function sortFactIds(ids: Iterable<string>): string[] {
  const unique = [...new Set(ids)];
  const n = (id: string): number => FACTS.get(id)?.n ?? Number.MAX_SAFE_INTEGER;
  return unique.sort((a, b) => n(a) - n(b) || (a < b ? -1 : a > b ? 1 : 0));
}
