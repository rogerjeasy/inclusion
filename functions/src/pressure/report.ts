// Criteria Pressure Map reports (ECO-02): input checks, kept pure for tests. A report is ONE
// randomized category and the method version; anything else is rejected, so no other data can be
// smuggled into the totals.
import {
  isPressureCategory,
  PRESSURE_METHOD,
  type PressureCategory,
} from '@inclusion/schema/pressure';

export const PRESSURE_COLLECTION = 'pressure';

export type ReportCheck =
  | { readonly ok: true; readonly category: PressureCategory }
  | { readonly ok: false; readonly reason: 'SHAPE' | 'CATEGORY' | 'METHOD' };

export function checkReport(data: unknown): ReportCheck {
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    return { ok: false, reason: 'SHAPE' };
  const d = data as Record<string, unknown>;
  const keys = Object.keys(d).sort();
  if (keys.length !== 2 || keys[0] !== 'category' || keys[1] !== 'method')
    return { ok: false, reason: 'SHAPE' };
  if (d.method !== PRESSURE_METHOD) return { ok: false, reason: 'METHOD' };
  if (!isPressureCategory(d.category)) return { ok: false, reason: 'CATEGORY' };
  return { ok: true, category: d.category };
}

/** The Firestore update for one accepted report: two counters and a coarse timestamp. */
export function totalsUpdate(
  category: PressureCategory,
  increment: (n: number) => unknown,
  now: Date,
): Record<string, unknown> {
  return {
    method: PRESSURE_METHOD,
    n: increment(1),
    // A nested map, not a dotted key: set(…, { merge: true }) merges maps but would store
    // "counts.X" as a literal field name.
    counts: { [category]: increment(1) },
    // Day precision only, so the document never records when a particular report arrived.
    updatedOn: now.toISOString().slice(0, 10),
  };
}
