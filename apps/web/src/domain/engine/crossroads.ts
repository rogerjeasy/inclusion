// Crossroads (GRAND-PRIZE §4.4): "which choice keeps my options alive?" A deterministic simulator
// that applies each hypothetical path to a copy of the confirmed facts (Door Check's applyPlan),
// re-runs the three-valued engine over the bundle on the day the path would stop working, and
// asks the Eligibility Calendar which doors would then open on a date. No model, no ranking and no
// recommendation: the output only lines up what each path leaves open. Mirrored in Kotlin and
// Swift and checked by the shared conformance vectors (`crossroadsPaths`).
import { factDef } from './catalog';
import {
  addMonths,
  compareDates,
  formatIsoDate,
  toEpochDay,
  type CivilDate,
  type IsoDate,
} from './dates';
import { reach } from './geo';
import { compareText, indexTrials } from './rank';
import { requireDate, screen, screenTrial } from './screen';
import { applyPlan, eligibilityCalendar, invalidateVerdicts } from './simulators';
import type { CriteriaProgram, Facts, Group, ScreenInput, ScreeningResults } from './types';

export type CrossroadsPathKind = 'THERAPY' | 'TRIAL' | 'TRIAL_ON_DATE' | 'WATCH';

/** One hypothetical path. Its letter (`id`) is what the comparison and the narrative cite. */
export interface CrossroadsPath {
  readonly id: string;
  readonly kind: CrossroadsPathKind;
  /** THERAPY: required. TRIAL kinds: the study drug's class if known, else INVESTIGATIONAL. */
  readonly therapyClass?: string;
  /** TRIAL kinds only. */
  readonly nctId?: string;
}

export interface CrossroadsOptions {
  /** "If this path stops working after N months" (whole months, 1 to 24). */
  readonly stopAfterMonths: number;
}

/** OK, or why the path could not be simulated (shown, never guessed around). */
export type CrossroadsStatus = 'OK' | 'UNKNOWN_CLASS' | 'UNKNOWN_TRIAL' | 'NO_DATE';

export interface CrossroadsDoor {
  readonly nctId: string;
  /** The criteria responsible: failing after the path (closed), or no longer failing (opened). */
  readonly criteria: readonly string[];
}

export interface CrossroadsDate {
  readonly nctId: string;
  readonly date: IsoDate;
}

export interface CrossroadsTravel {
  /** Straight-line distance to the nearest recruiting site in the patient's radius, km. */
  readonly km: number;
  /** Round trip at the published planning speed (TRAVEL_KMH), whole minutes. */
  readonly roundTripMinutes: number;
  /** Study visits per month in tenths (14 = 1.4), from the Burden Profile; null if not listed. */
  readonly visitsPerMonthTenths: number | null;
  /** Travel time per month, whole minutes; null when the visit frequency is not listed. */
  readonly monthlyMinutes: number | null;
}

export type CrossroadsEventKind = 'TODAY' | 'START' | 'STOP' | 'OPENS';

export interface CrossroadsEvent {
  readonly kind: CrossroadsEventKind;
  readonly date: IsoDate;
  /** Days from today, for a horizontal timeline. */
  readonly day: number;
  readonly nctId?: string;
}

export interface CrossroadsOutcome {
  readonly pathId: string;
  readonly kind: CrossroadsPathKind;
  readonly status: CrossroadsStatus;
  /** The class the simulator added (null for WATCH or a path that could not run). */
  readonly therapyClass: string | null;
  readonly nctId: string | null;
  /** When the path starts: today, or the trial's Eligibility Calendar date. Null for WATCH. */
  readonly startDate: IsoDate | null;
  /** When the path is assumed to stop working (start, or today for WATCH, + N months). */
  readonly stopDate: IsoDate | null;
  /** The path's own trial on its start date (TRIAL kinds), with today's facts. */
  readonly ownGroup: Group | null;
  /** Doors open today (Possible match or Needs a conversation), without the path's own trial. */
  readonly openNow: readonly string[];
  /** Open today; Not a match after the path stops, with no later date either. */
  readonly closed: readonly CrossroadsDoor[];
  /** Open today and still open after the path stops. */
  readonly stillOpen: readonly string[];
  /** Not a match today because of rules only, open after the path stops. */
  readonly opened: readonly CrossroadsDoor[];
  /** Not a match after the path stops only because of waiting windows: the date each opens. */
  readonly opensOn: readonly CrossroadsDate[];
  /** Travel to the path's own trial (TRIAL kinds with a location), else null. */
  readonly travel: CrossroadsTravel | null;
  readonly timeline: readonly CrossroadsEvent[];
}

export interface CrossroadsResult {
  readonly now: IsoDate;
  readonly stopAfterMonths: number;
  readonly openNow: readonly string[];
  readonly paths: readonly CrossroadsOutcome[];
}

/** Planning speed for travel time from straight-line distance (an estimate, said on screen). */
export const TRAVEL_KMH = 60;
export const MIN_STOP_MONTHS = 1;
export const MAX_STOP_MONTHS = 24;
/** The fallback class for a study drug the listing does not name. */
export const INVESTIGATIONAL_CLASS = 'INVESTIGATIONAL';

/** Whole months in [MIN_STOP_MONTHS, MAX_STOP_MONTHS]; anything that is not a number → 6. */
export function stopMonths(n: number): number {
  if (!Number.isFinite(n)) return 6;
  return Math.min(MAX_STOP_MONTHS, Math.max(MIN_STOP_MONTHS, Math.trunc(n)));
}

const isOpen = (g: Group): boolean => g !== 'NOT_A_MATCH';

/**
 * Study visits per 30 days from the Burden Profile, as a fraction (numerator, denominator) so every
 * platform rounds the same: EVERY_N_WEEKS → 30 / 7N, WEEKLY → 30 / 7, MONTHLY → 1. Else null.
 */
export function visitRate(program: CriteriaProgram): { num: number; den: number } | null {
  const v = program.burden.find((b) => b.item === 'VISIT_FREQUENCY')?.value;
  if (v === 'WEEKLY') return { num: 30, den: 7 };
  if (v === 'MONTHLY') return { num: 1, den: 1 };
  const m = v === undefined ? null : /^EVERY_(\d+)_WEEKS$/.exec(v);
  const w = m ? Number(m[1]) : NaN;
  return Number.isInteger(w) && w > 0 ? { num: 30, den: 7 * w } : null;
}

/** Travel to the nearest recruiting site in range, from site coordinates, on the device. */
export function travelTo(program: CriteriaProgram, input: ScreenInput): CrossroadsTravel | null {
  if (input.profile === null) return null;
  const km = reach(program, input.profile).distanceKm;
  if (km === null) return null;
  const roundTripMinutes = Math.round((km * 2 * 60) / TRAVEL_KMH);
  const rate = visitRate(program);
  return {
    km,
    roundTripMinutes,
    visitsPerMonthTenths: rate === null ? null : Math.round((rate.num * 10) / rate.den),
    monthlyMinutes: rate === null ? null : Math.round((roundTripMinutes * rate.num) / rate.den),
  };
}

const openIds = (r: ScreeningResults, skip: string | null): string[] =>
  r.trials.filter((t) => isOpen(t.group) && t.nctId !== skip).map((t) => t.nctId);

const days = (from: CivilDate, to: CivilDate): number => toEpochDay(to) - toEpochDay(from);

function failed(
  input: ScreenInput,
  path: CrossroadsPath,
  status: CrossroadsStatus,
  openNow: readonly string[],
): CrossroadsOutcome {
  return {
    pathId: path.id,
    kind: path.kind,
    status,
    therapyClass: null,
    nctId: path.nctId ?? null,
    startDate: null,
    stopDate: null,
    ownGroup: null,
    openNow,
    closed: [],
    stillOpen: [],
    opened: [],
    opensOn: [],
    travel: null,
    timeline: [{ kind: 'TODAY', date: input.now, day: 0 }],
  };
}

/** Simulates one path against today's screening. */
export function simulatePath(
  input: ScreenInput,
  path: CrossroadsPath,
  options: CrossroadsOptions,
  before: ScreeningResults = screen(input),
): CrossroadsOutcome {
  const now = requireDate(input.now);
  const months = stopMonths(options.stopAfterMonths);
  const programs = indexTrials(input.trials);
  const isTrial = path.kind === 'TRIAL' || path.kind === 'TRIAL_ON_DATE';
  const own = isTrial ? (path.nctId ?? null) : null;
  const openNow = openIds(before, own);

  // ---- what the path is: a class to add, and a start date ----
  const classes = factDef('prior_therapy_classes')?.domain ?? [];
  const therapyClass =
    path.kind === 'WATCH'
      ? null
      : path.kind === 'THERAPY'
        ? (path.therapyClass ?? '')
        : (path.therapyClass ?? INVESTIGATIONAL_CLASS);
  if (therapyClass !== null && !classes.includes(therapyClass))
    return failed(input, path, 'UNKNOWN_CLASS', openNow);
  const program = own === null ? undefined : programs.get(own);
  if (isTrial && !program) return failed(input, path, 'UNKNOWN_TRIAL', openNow);

  let start: CivilDate | null = path.kind === 'WATCH' ? null : now;
  let ownGroup: Group | null = null;
  if (program && path.kind === 'TRIAL') {
    ownGroup = screenTrial(program, input.facts, input.verdicts, input.profile, now).group;
  } else if (program && path.kind === 'TRIAL_ON_DATE') {
    const entry = eligibilityCalendar(input, before).find((e) => e.nctId === program.nctId);
    if (!entry) return failed(input, path, 'NO_DATE', openNow);
    start = requireDate(entry.date);
    ownGroup = entry.groupOnDate;
  }
  const stop = addMonths(start ?? now, months);
  const stopIso = formatIsoDate(stop);

  // ---- the facts on the day the path stops: the class added, one more line, dates reset ----
  let facts: Facts = input.facts;
  let changed = new Set<string>();
  if (therapyClass !== null) {
    const planned = applyPlan(input.facts, { therapyClass, newMetastaticLine: true }, stopIso);
    facts = planned.facts;
    changed = planned.changed;
  }
  const afterInput: ScreenInput = {
    ...input,
    facts,
    now: stopIso,
    verdicts: invalidateVerdicts(input.trials, input.verdicts, changed),
  };
  const after = screen(afterInput);
  const calendar = eligibilityCalendar(afterInput, after).filter((e) => e.nctId !== own);
  const dated = new Set(calendar.map((e) => e.nctId));
  const afterById = new Map(after.trials.map((t) => [t.nctId, t]));

  const closed: CrossroadsDoor[] = [];
  const stillOpen: string[] = [];
  for (const id of openNow) {
    const a = afterById.get(id);
    if (a && isOpen(a.group)) stillOpen.push(id);
    else if (!dated.has(id)) closed.push({ nctId: id, criteria: a ? a.reasons : [] });
  }
  // A door "opens" only when every reason it was closed is a deterministic rule: a dropped AI
  // verdict reappearing as unknown is not a door opening (as in Door Check).
  const opened: CrossroadsDoor[] = [];
  for (const b of before.trials) {
    if (isOpen(b.group) || b.nctId === own) continue;
    const a = afterById.get(b.nctId);
    if (!a || !isOpen(a.group)) continue;
    const hard = new Set((programs.get(b.nctId)?.hard ?? []).map((h) => h.id));
    if (b.reasons.length === 0 || !b.reasons.every((r) => hard.has(r))) continue;
    opened.push({ nctId: b.nctId, criteria: b.reasons.filter((r) => !a.reasons.includes(r)) });
  }
  const opensOn = calendar.map((e) => ({ nctId: e.nctId, date: e.date }));

  const timeline: CrossroadsEvent[] = [{ kind: 'TODAY', date: input.now, day: 0 }];
  if (start !== null && compareDates(start, now) > 0)
    timeline.push({ kind: 'START', date: formatIsoDate(start), day: days(now, start) });
  else if (start !== null) timeline.push({ kind: 'START', date: input.now, day: 0 });
  timeline.push({ kind: 'STOP', date: stopIso, day: days(now, stop) });
  for (const e of opensOn)
    timeline.push({
      kind: 'OPENS',
      date: e.date,
      day: days(now, requireDate(e.date)),
      nctId: e.nctId,
    });

  return {
    pathId: path.id,
    kind: path.kind,
    status: 'OK',
    therapyClass,
    nctId: own,
    startDate: start === null ? null : formatIsoDate(start),
    stopDate: stopIso,
    ownGroup,
    openNow,
    closed: closed.sort((x, y) => compareText(x.nctId, y.nctId)),
    stillOpen: stillOpen.sort(compareText),
    opened: opened.sort((x, y) => compareText(x.nctId, y.nctId)),
    opensOn,
    travel: program ? travelTo(program, input) : null,
    timeline,
  };
}

/** Every path against the same screening of today. Never ranks or picks one. */
export function crossroads(
  input: ScreenInput,
  paths: readonly CrossroadsPath[],
  options: CrossroadsOptions,
): CrossroadsResult {
  const before = screen(input);
  const outcomes = paths.map((p) => simulatePath(input, p, options, before));
  return {
    now: input.now,
    stopAfterMonths: stopMonths(options.stopAfterMonths),
    openNow: openIds(before, null),
    paths: outcomes,
  };
}
