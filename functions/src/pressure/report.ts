// Criteria Pressure Map reports (ECO-02): input checks, kept pure for tests. A report is ONE
// randomized category and the method version; anything else is rejected, so no other data can be
// smuggled into the totals.
import { createHash } from 'node:crypto';
import {
  isPressureCategory,
  PRESSURE_METHOD,
  PRESSURE_REPORT_INTERVAL_DAYS,
  type PressureCategory,
} from '@inclusion/schema/pressure';

export const PRESSURE_COLLECTION = 'pressure';
/**
 * Private, server-only: one document per sender, keyed by a hash of the account ID, holding only
 * the day of the last report. It never holds the category, so it can't link anyone to a report;
 * it only lets the server refuse a second report inside the interval.
 */
export const PRESSURE_SENDERS = 'pressureSenders';

export function senderKey(uid: string): string {
  return createHash('sha256').update(`inclusion-pressure-v1:${uid}`).digest('hex');
}

/** Whether a sender whose last report was on `lastOn` (YYYY-MM-DD) may report on `today`. */
export function mayReport(lastOn: unknown, today: Date): boolean {
  if (typeof lastOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lastOn)) return true;
  const days = (today.getTime() - Date.parse(`${lastOn}T00:00:00Z`)) / 86_400_000;
  return !(days < PRESSURE_REPORT_INTERVAL_DAYS);
}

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
