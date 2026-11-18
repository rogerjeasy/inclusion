// Compiler drift monitor (OPS-07), pure. Each night (when Remote Config `drift_monitor_enabled` is
// on) a small random sample of published trials is queued as drift probes. The console recompiles
// each probe with the SAME compiler version through Firebase AI Logic (Functions never call a
// model, ADR-01), and checkDrift compares the new rules with the published ones. Agreement below 1
// on an unchanged record means the model's behaviour moved.
import { createHash } from 'node:crypto';
import {
  COMPILER_VERSIONS,
  compareRules,
  diffRules,
  sameScope,
  type CriteriaProgram1,
  type RuleChange,
} from '@inclusion/trials';

export const DRIFT_PROBES = 'driftProbes';
export const DRIFT_CANDIDATES = 'driftCandidates';
export const DRIFT_REPORTS = 'driftReports';
/** Changes kept per trial in a report (the reviewer sees the first ones; counts are complete). */
export const MAX_REPORTED_CHANGES = 20;

export interface PublishedTrial {
  readonly nctId: string;
  readonly sourceHash: string;
  readonly compilerVersion: string;
}

/**
 * The night's sample: `size` published trials, chosen by a hash of the day and the trial, so the
 * choice is random-looking, reproducible, and different every night. Only trials compiled with a
 * prompt version still shipped can be recompiled the same way.
 */
export function sampleForDrift(
  trials: readonly PublishedTrial[],
  day: string,
  size: number,
): PublishedTrial[] {
  const rank = (t: PublishedTrial) =>
    createHash('sha256').update(`drift|${day}|${t.nctId}|${t.sourceHash}`).digest('hex');
  return trials
    .filter((t) => (COMPILER_VERSIONS as readonly string[]).includes(t.compilerVersion))
    .map((t) => ({ t, r: rank(t) }))
    .sort((a, b) => a.r.localeCompare(b.r))
    .slice(0, Math.max(0, size))
    .map((x) => x.t);
}

export interface DriftResult {
  readonly nctId: string;
  readonly compilerVersion: string;
  readonly model: string;
  /** Hard-rule agreement of the recompile with the published program (1 = identical). */
  readonly agreement: number;
  readonly scopeAgrees: boolean;
  readonly drifted: boolean;
  readonly changeCount: number;
  readonly changes: readonly RuleChange[];
}

export function driftResult(
  published: CriteriaProgram1,
  recompiled: CriteriaProgram1,
  model: string,
): DriftResult {
  const rules = compareRules(published, recompiled);
  const diff = diffRules(published, recompiled);
  const scopeAgrees = sameScope(published, recompiled);
  return {
    nctId: published.nctId,
    compilerVersion: published.compilerVersion,
    model,
    agreement: rules.agreement,
    scopeAgrees,
    drifted: rules.agreement < 1 || !scopeAgrees || diff.changes.length > 0,
    changeCount: diff.changes.length,
    changes: diff.changes.slice(0, MAX_REPORTED_CHANGES),
  };
}

/** Today's report document ID. */
export const driftReportId = (day: string) => `day-${day}`;
