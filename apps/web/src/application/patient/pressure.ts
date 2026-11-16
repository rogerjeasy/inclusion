// Criteria Pressure Map (ECO-02), patient side: decide whether to report after a screening, and
// what. The true category is computed and randomized here, on the device; only the randomized one
// is handed to the PressurePort. Never from a demo (synthetic data), never without opt-in, and at
// most once per interval.
import {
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

/** The randomized category to send, or null when there is nothing to report. */
export function pressureReport(
  results: ScreeningResults,
  random: () => number,
): PressureCategory | null {
  const truth = screeningBlocker(results);
  return truth === null ? null : randomize(truth, random);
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
