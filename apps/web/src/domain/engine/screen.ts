// The matching engine (architecture §9): screen(facts, trials, profile, verdicts, now).
// Pure: no I/O, no model, no clock of its own. The same function powers the results, Door
// Check, the Eligibility Calendar, One Fact Away and near misses.
import { evaluateTrial, type SoftOverride } from './classify';
import { parseIsoDate, type CivilDate } from './dates';
import { resolveFact } from './facts';
import { reach } from './geo';
import { compareRanked, compareText } from './rank';
import {
  DEFAULT_CONFIG,
  type CriteriaProgram,
  type EngineConfig,
  type ExcludedTrial,
  type Facts,
  type LocationProfile,
  type ScreenInput,
  type ScreeningResults,
  type TrialResult,
  type Verdicts,
} from './types';

export class EngineInputError extends Error {
  override readonly name = 'EngineInputError';
}

export function requireDate(now: string): CivilDate {
  const d = parseIsoDate(now);
  if (!d) throw new EngineInputError('now must be an ISO date (YYYY-MM-DD)');
  return d;
}

/** Checks a location profile, as `screen` does (an invalid one is an input error). */
export function validProfile(p: LocationProfile | null): LocationProfile | null {
  if (p === null) return null;
  const ok =
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lon) <= 180 &&
    Number.isFinite(p.radiusKm) &&
    p.radiusKm >= 0;
  if (!ok) throw new EngineInputError('profile must have valid coordinates and a radius');
  return p;
}

/** Evaluates one trial in full, including its reach. Exposed for the simulators. */
export function screenTrial(
  trial: CriteriaProgram,
  facts: Facts,
  verdicts: Verdicts,
  profile: LocationProfile | null,
  now: CivilDate,
  override?: SoftOverride,
): TrialResult {
  const r = reach(trial, profile);
  const e = evaluateTrial(trial, facts, verdicts, now, override);
  return {
    nctId: trial.nctId,
    group: e.group,
    criteria: e.criteria,
    reasons: e.reasons,
    openKey: e.openKey,
    openOther: e.openOther,
    distanceKm: r.distanceKm,
    sitesInRadius: r.sitesInRadius,
    nearestSite: r.nearestSite,
    notYetChecked: e.notYetChecked,
  };
}

/** Location, recruiting and cancer-type filter (§9.3 step 1). Null means the trial is kept. */
export function exclusionOf(
  trial: CriteriaProgram,
  facts: Facts,
  profile: LocationProfile | null,
  now: CivilDate,
): ExcludedTrial | null {
  const cancer = resolveFact(facts, 'primary_cancer', now);
  if (cancer.state === 'SCALAR' && !trial.scope.includes(cancer.value as string)) {
    return { nctId: trial.nctId, reason: 'OUT_OF_SCOPE' };
  }
  const r = reach(trial, profile);
  if (!r.recruiting) return { nctId: trial.nctId, reason: 'NO_RECRUITING_SITE' };
  if (r.sitesInRadius === 0) return { nctId: trial.nctId, reason: 'OUT_OF_AREA' };
  return null;
}

export function resolveConfig(config: Partial<EngineConfig> | undefined): EngineConfig {
  const size = config?.shortlistSize;
  return {
    shortlistSize:
      typeof size === 'number' && Number.isInteger(size) && size >= 0
        ? size
        : DEFAULT_CONFIG.shortlistSize,
  };
}

export interface ScreenOptions {
  readonly override?: SoftOverride;
}

/** Screens the patient against every trial: filter, evaluate, classify, rank, shortlist. */
export function screen(input: ScreenInput, options: ScreenOptions = {}): ScreeningResults {
  const now = requireDate(input.now);
  const profile = validProfile(input.profile);
  const config = resolveConfig(input.config);
  const programs = new Map<string, CriteriaProgram>();
  const excluded: ExcludedTrial[] = [];
  const evaluated: TrialResult[] = [];

  for (const trial of input.trials) {
    if (programs.has(trial.nctId)) continue; // a bundle never holds duplicates; keep the first
    programs.set(trial.nctId, trial);
    const ex = exclusionOf(trial, input.facts, profile, now);
    if (ex) {
      excluded.push(ex);
      continue;
    }
    evaluated.push(screenTrial(trial, input.facts, input.verdicts, profile, now, options.override));
  }

  const candidates = evaluated
    .filter((t) => t.group !== 'NOT_A_MATCH')
    .sort((a, b) => compareRanked(a, b, programs));
  const notAMatch = evaluated
    .filter((t) => t.group === 'NOT_A_MATCH')
    .sort((a, b) => compareText(a.nctId, b.nctId));

  return {
    trials: [...candidates, ...notAMatch],
    ranking: candidates.map((t) => t.nctId),
    excluded: excluded.sort((a, b) => compareText(a.nctId, b.nctId)),
    shortlist: candidates
      .filter((t) => t.notYetChecked)
      .slice(0, config.shortlistSize)
      .map((t) => t.nctId),
  };
}
