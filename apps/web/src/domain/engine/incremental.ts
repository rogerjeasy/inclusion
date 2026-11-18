// Incremental re-screening (MAT-11). A new record, an edited fact, a new judge verdict or a new
// trial list re-checks only the trials it can affect; every other trial keeps its last result.
// The output is identical to a full `screen` of the same input (tests prove it on random edits):
// - a trial depends on the facts its rules read (its dependency index) and on the cancer type
//   (the scope filter), and on the verdicts of its own soft questions;
// - a changed program (a new trial list) is always re-checked;
// - a new date or a new location re-checks everything (time windows, freshness, distance).
import { factsOf } from './predicates';
import { exclusionOf, requireDate, resolveConfig, screenTrial, validProfile } from './screen';
import { compareRanked, compareText } from './rank';
import type {
  CriteriaProgram,
  ExcludedTrial,
  FactInput,
  LocationProfile,
  ScreenInput,
  ScreeningResults,
  TrialResult,
  Verdicts,
} from './types';

type Outcome = { readonly kind: 'RESULT'; readonly result: TrialResult } | ExcludedOutcome;
type ExcludedOutcome = { readonly kind: 'EXCLUDED'; readonly excluded: ExcludedTrial };

/** What the last screening computed, kept to make the next one incremental. */
export interface ScreenCache {
  readonly input: ScreenInput;
  readonly results: ScreeningResults;
  readonly outcomes: ReadonlyMap<
    string,
    { readonly program: CriteriaProgram; readonly outcome: Outcome }
  >;
}

export interface IncrementalScreen {
  readonly results: ScreeningResults;
  readonly cache: ScreenCache;
  /** NCT IDs evaluated again this time (everything on a full screening). */
  readonly rescreened: readonly string[];
  /** Whether every trial was evaluated (no usable cache, a new date or a new location). */
  readonly full: boolean;
}

/** The facts a trial's evaluation reads: its rules' facts and the cancer type (scope filter). */
export function dependencyIndex(trial: CriteriaProgram): ReadonlySet<string> {
  const ids = new Set<string>(['primary_cancer']);
  for (const h of trial.hard) for (const f of factsOf(h)) ids.add(f);
  for (const q of trial.soft) for (const f of q.facts) ids.add(f);
  return ids;
}

const depsCache = new WeakMap<CriteriaProgram, ReadonlySet<string>>();
const depsOf = (p: CriteriaProgram): ReadonlySet<string> => {
  let d = depsCache.get(p);
  if (!d) {
    d = dependencyIndex(p);
    depsCache.set(p, d);
  }
  return d;
};

const keyCache = new WeakMap<CriteriaProgram, string>();
/** A content key for a program, so an identical program from a reloaded list is recognized. */
const programKey = (p: CriteriaProgram): string => {
  let k = keyCache.get(p);
  if (k === undefined) {
    k = JSON.stringify(p);
    keyCache.set(p, k);
  }
  return k;
};
const sameProgram = (a: CriteriaProgram, b: CriteriaProgram): boolean =>
  a === b || programKey(a) === programKey(b);

const factKey = (f: FactInput | undefined): string => (f === undefined ? '' : JSON.stringify(f));

/** Fact IDs whose value, date, completeness or qualifier differ between two fact sets. */
export function changedFacts(
  a: Readonly<Record<string, FactInput>>,
  b: Readonly<Record<string, FactInput>>,
): Set<string> {
  const out = new Set<string>();
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = Object.hasOwn(a, id) ? a[id] : undefined;
    const y = Object.hasOwn(b, id) ? b[id] : undefined;
    if (factKey(x) !== factKey(y)) out.add(id);
  }
  return out;
}

function changedVerdicts(a: Verdicts, b: Verdicts): Set<string> {
  const out = new Set<string>();
  for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = Object.hasOwn(a, q) ? a[q] : undefined;
    const y = Object.hasOwn(b, q) ? b[q] : undefined;
    if (x !== y) out.add(q);
  }
  return out;
}

const sameProfile = (a: LocationProfile | null, b: LocationProfile | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.lat === b.lat && a.lon === b.lon && a.radiusKm === b.radiusKm);

function affected(
  p: CriteriaProgram,
  facts: ReadonlySet<string>,
  verdicts: ReadonlySet<string>,
): boolean {
  const deps = depsOf(p);
  for (const f of facts) if (deps.has(f)) return true;
  if (verdicts.size > 0) for (const q of p.soft) if (verdicts.has(q.qhash)) return true;
  return false;
}

/**
 * Screens like `screen(input)`, re-evaluating only the trials that `previous` cannot vouch for.
 * Pass the returned cache back next time.
 */
export function screenIncremental(
  previous: ScreenCache | null,
  input: ScreenInput,
): IncrementalScreen {
  const now = requireDate(input.now);
  const profile = validProfile(input.profile);
  const full =
    previous === null ||
    previous.input.now !== input.now ||
    !sameProfile(previous.input.profile, profile);
  const facts = full ? new Set<string>() : changedFacts(previous.input.facts, input.facts);
  const verdicts = full
    ? new Set<string>()
    : changedVerdicts(previous.input.verdicts, input.verdicts);

  const outcomes = new Map<string, { program: CriteriaProgram; outcome: Outcome }>();
  const programs = new Map<string, CriteriaProgram>();
  const rescreened: string[] = [];
  for (const trial of input.trials) {
    if (programs.has(trial.nctId)) continue; // a bundle never holds duplicates; keep the first
    programs.set(trial.nctId, trial);
    const last = full ? undefined : previous?.outcomes.get(trial.nctId);
    if (last && sameProgram(last.program, trial) && !affected(trial, facts, verdicts)) {
      outcomes.set(trial.nctId, { program: trial, outcome: last.outcome });
      continue;
    }
    rescreened.push(trial.nctId);
    const ex = exclusionOf(trial, input.facts, profile, now);
    outcomes.set(trial.nctId, {
      program: trial,
      outcome: ex
        ? { kind: 'EXCLUDED', excluded: ex }
        : {
            kind: 'RESULT',
            result: screenTrial(trial, input.facts, input.verdicts, profile, now),
          },
    });
  }

  const excluded: ExcludedTrial[] = [];
  const evaluated: TrialResult[] = [];
  for (const { outcome } of outcomes.values()) {
    if (outcome.kind === 'EXCLUDED') excluded.push(outcome.excluded);
    else evaluated.push(outcome.result);
  }
  const config = resolveConfig(input.config);
  const candidates = evaluated
    .filter((t) => t.group !== 'NOT_A_MATCH')
    .sort((a, b) => compareRanked(a, b, programs));
  const notAMatch = evaluated
    .filter((t) => t.group === 'NOT_A_MATCH')
    .sort((a, b) => compareText(a.nctId, b.nctId));
  const results: ScreeningResults = {
    trials: [...candidates, ...notAMatch],
    ranking: candidates.map((t) => t.nctId),
    excluded: excluded.sort((a, b) => compareText(a.nctId, b.nctId)),
    shortlist: candidates
      .filter((t) => t.notYetChecked)
      .slice(0, config.shortlistSize)
      .map((t) => t.nctId),
  };
  return { results, cache: { input, results, outcomes }, rescreened, full };
}
