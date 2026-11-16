// Criteria Pressure Map (ECO-02), patient side: decide whether to report after a screening, and
// what. The true category is computed and randomized here, on the device; only the randomized one
// is handed to the PressurePort. Never from a demo (synthetic data), never without opt-in, and at
// most once per interval.
import {
  isPressureCategory,
  PRESSURE_REPORT_INTERVAL_DAYS,
  randomize,
  topBlocker,
  type PressureCategory,
} from '@inclusion/schema/pressure';
import type { ScreeningResults } from '../../domain';

/** The kind of rule that blocked the most trials in this screening, or null. */
export function screeningBlocker(results: ScreeningResults): PressureCategory | null {
  return topBlocker(
    results.trials
      .filter((t) => t.group === 'NOT_A_MATCH')
      .map((t) => t.criteria.filter((c) => c.outcome === 'FAIL').flatMap((c) => c.facts)),
  );
}

export function pressureDue(
  optedIn: boolean,
  lastSentAt: string | undefined,
  isDemo: boolean,
  now: Date,
): boolean {
  if (!optedIn || isDemo) return false;
  if (!lastSentAt) return true;
  const last = Date.parse(lastSentAt);
  return (
    !Number.isFinite(last) || now.getTime() - last >= PRESSURE_REPORT_INTERVAL_DAYS * 86_400_000
  );
}

/**
 * The randomized category to send, or null when there is nothing to report. Permanent randomized
 * response (as in RAPPOR): the answer for a true category is drawn once and kept (encrypted, on the
 * device) in `memo`, and the same answer is sent every time that category is the blocker again. So
 * weekly reports don't add up: the privacy cost is bounded by the number of distinct categories
 * this device has ever reported, not by how many times it reported.
 */
export function pressureReport(
  results: ScreeningResults,
  random: () => number,
  memo: Readonly<Record<string, string>> = {},
): { readonly send: PressureCategory; readonly memo: Record<string, string> } | null {
  const truth = screeningBlocker(results);
  if (truth === null) return null;
  const kept = memo[truth];
  const send = isPressureCategory(kept) ? kept : randomize(truth, random);
  return { send, memo: { ...memo, [truth]: send } };
}

// The UI reads the shared method (estimates, suppression, labels) through the application layer.
export {
  estimatePressure,
  PRESSURE_CATEGORIES,
  PRESSURE_MIN_REPORTS,
  truthProbability,
  type PressureCategory,
  type PressureMap,
} from '@inclusion/schema/pressure';
