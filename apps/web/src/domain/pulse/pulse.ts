// Daily Pulse: the deterministic half. A check-in is one day's PRO-CTCAE
// ratings (0-4 per attribute) and an optional temperature. The triage engine evaluates a
// triage-program-1 over the check-ins; trends, the weekly Symptom Story and fact-drift proposals
// are computed from the same data. No model is involved anywhere in this file, and the Kotlin and
// Swift engines mirror it (packages/conformance/triage keeps the three identical).
import type {
  Attribute,
  Condition,
  SymptomId,
  TriageProgram1,
} from '@inclusion/schema/generated/ts/triage-program-1.d.ts';
import { addDays, formatIsoDate, parseIsoDate, type IsoDate } from '../engine/dates';

export type { Attribute, SymptomId, TriageProgram1 };
export type TriageProgram = TriageProgram1;
export type TriageRule = TriageProgram1['rules'][number];
export type TriageCite = TriageRule['cites'][number];

/** The tap-scale symptoms, in the order the check-in shows them. */
export const SYMPTOMS: readonly SymptomId[] = [
  'fatigue',
  'pain',
  'decreased_appetite',
  'nausea',
  'vomiting',
  'diarrhea',
  'constipation',
  'mouth_sores',
  'shortness_of_breath',
  'numbness_tingling',
  'chills',
];

export const ATTRIBUTES: readonly Attribute[] = ['frequency', 'severity', 'interference'];

/** CDC: 100.4 °F (38 °C) or higher during chemotherapy is a fever (the program's floor). */
export const FEVER_C = 38.0;
export const MIN_TEMPERATURE_C = 34.0;
export const MAX_TEMPERATURE_C = 43.0;

/** One symptom's ratings, 0 (none) to 4 (very severe / almost constantly / very much). */
export type Rating = Readonly<Partial<Record<Attribute, number>>>;
export type Ratings = Readonly<Partial<Record<SymptomId, Rating>>>;

/** A graded item read from the patient's own words, with the words that say it. */
export interface PulseItem {
  readonly symptom: SymptomId;
  readonly attribute: Attribute;
  readonly value: number;
  readonly quote: string;
}

export type TriageLevel = 'RED' | 'AMBER' | 'GREEN';

/** The triage decision saved with a check-in (what the patient was shown that day). */
export interface StoredTriage {
  readonly level: TriageLevel;
  readonly rules: readonly string[];
  readonly revision: number;
}

/** One day's check-in. Kept only in the encrypted vault. */
export interface CheckIn {
  /** The device's local calendar day. One check-in per day; saving again replaces it. */
  readonly date: IsoDate;
  readonly at: string;
  /** Only the symptoms rated above 0. A symptom left out was rated "none". */
  readonly ratings: Ratings;
  /** Degrees Celsius, one decimal. */
  readonly temperatureC?: number;
  /** Body weight in kilograms, one decimal (optional; the trend goes to the visit agenda). */
  readonly weightKg?: number;
  /** The patient's own words (read on this device only). */
  readonly note?: string;
  /** Items the patient confirmed from their words (already merged into `ratings`). */
  readonly items?: readonly PulseItem[];
  readonly triage?: StoredTriage;
}

// ---------- Numbers ----------

const round1 = (x: number): number => Math.round(x * 10) / 10;
const tenths = (x: number): number => Math.round(x * 10);

export const fahrenheitToCelsius = (f: number): number => round1(((f - 32) * 5) / 9);
export const celsiusToFahrenheit = (c: number): number => round1((c * 9) / 5 + 32);

/** A plausible body temperature in °C (one decimal), or null. */
export function cleanTemperature(c: number): number | null {
  if (!Number.isFinite(c)) return null;
  const r = round1(c);
  return r >= MIN_TEMPERATURE_C && r <= MAX_TEMPERATURE_C ? r : null;
}

export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 300;
const KG_PER_POUND = 0.45359237;

export const poundsToKg = (lb: number): number => round1(lb * KG_PER_POUND);
export const kgToPounds = (kg: number): number => round1(kg / KG_PER_POUND);

/** A plausible body weight in kg (one decimal), or null. */
export function cleanWeight(kg: number): number | null {
  if (!Number.isFinite(kg)) return null;
  const r = round1(kg);
  return r >= MIN_WEIGHT_KG && r <= MAX_WEIGHT_KG ? r : null;
}

const validScore = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4;

export function score(c: CheckIn | undefined, symptom: SymptomId, attribute: Attribute): number {
  const v = c?.ratings[symptom]?.[attribute];
  return validScore(v) ? v : 0;
}

/** A symptom's worst rating on a check-in, over every attribute (0 when not rated). */
export function worst(c: CheckIn, symptom: SymptomId): number {
  return Math.max(0, ...ATTRIBUTES.map((a) => score(c, symptom, a)));
}

/** Merges confirmed items into the ratings: the higher rating wins. */
export function mergeItems(ratings: Ratings, items: readonly PulseItem[]): Ratings {
  const out: Partial<Record<SymptomId, Partial<Record<Attribute, number>>>> = {};
  for (const [s, r] of Object.entries(ratings)) out[s as SymptomId] = { ...r };
  for (const i of items) {
    const r = (out[i.symptom] ??= {});
    r[i.attribute] = Math.max(r[i.attribute] ?? 0, i.value);
  }
  return out;
}

// ---------- Days ----------

function shift(date: IsoDate, days: number): IsoDate {
  const c = parseIsoDate(date);
  return c ? formatIsoDate(addDays(c, days)) : date;
}

/** The last `n` calendar days ending on `end`, oldest first. */
export function lastDays(end: IsoDate, n: number): IsoDate[] {
  return Array.from({ length: n }, (_, i) => shift(end, i - (n - 1)));
}

function byDate(checkins: readonly CheckIn[]): Map<IsoDate, CheckIn> {
  const m = new Map<IsoDate, CheckIn>();
  for (const c of checkins) {
    const prev = m.get(c.date);
    if (!prev || prev.at <= c.at) m.set(c.date, c);
  }
  return m;
}

// ---------- Triage ----------

export interface FiredRule {
  readonly id: string;
  readonly level: 'RED' | 'AMBER';
  readonly message: TriageRule['message'];
  readonly cites: readonly TriageCite[];
}

/** A self-care tip from the program whose condition holds today. It never changes the level. */
export interface ShownTip {
  readonly id: string;
  readonly message: NonNullable<TriageProgram1['tips']>[number]['message'];
  readonly cites: readonly TriageCite[];
}

export interface TriageResult {
  readonly level: TriageLevel;
  /** RED rules first, then AMBER, each in program order. */
  readonly fired: readonly FiredRule[];
  /** The program's self-care tips that hold today, in program order. */
  readonly tips: readonly ShownTip[];
  readonly revision: number;
}

function holds(
  cond: Condition,
  date: IsoDate,
  days: ReadonlyMap<IsoDate, CheckIn>,
  depth: number,
): boolean {
  const today = days.get(date);
  switch (cond.op) {
    case 'temperatureAtLeast':
      return (
        today?.temperatureC !== undefined && tenths(today.temperatureC) >= tenths(cond.celsius)
      );
    case 'scoreAtLeast':
      return score(today, cond.symptom, cond.attribute) >= cond.value;
    case 'sustained':
      if (depth > 0) return false;
      for (let k = 0; k < cond.days; k++) {
        const d = shift(date, -k);
        if (!days.has(d) || !holds(cond.when, d, days, depth + 1)) return false;
      }
      return true;
    case 'any':
      return cond.args.some((a) => holds(a, date, days, depth));
    case 'all':
      return cond.args.every((a) => holds(a, date, days, depth));
    default:
      return false;
  }
}

/**
 * Evaluates the program for the check-in on `date`, with the earlier check-ins as history.
 * No check-in that day means GREEN with nothing fired (the screen asks for one first).
 */
export function triage(
  program: TriageProgram,
  checkins: readonly CheckIn[],
  date: IsoDate,
): TriageResult {
  const days = byDate(checkins.filter((c) => c.date <= date));
  const fired: FiredRule[] = [];
  const tips: ShownTip[] = [];
  if (days.has(date)) {
    for (const r of program.rules)
      if (holds(r.when, date, days, 0))
        fired.push({ id: r.id, level: r.level, message: r.message, cites: r.cites });
    for (const tip of program.tips ?? [])
      if (holds(tip.when, date, days, 0))
        tips.push({ id: tip.id, message: tip.message, cites: tip.cites });
  }
  const ordered = [
    ...fired.filter((f) => f.level === 'RED'),
    ...fired.filter((f) => f.level === 'AMBER'),
  ];
  const level: TriageLevel = ordered[0]?.level ?? 'GREEN';
  return { level, fired: ordered, tips, revision: program.revision };
}

const CONDITION_OPS = new Set(['temperatureAtLeast', 'scoreAtLeast', 'sustained', 'any', 'all']);

function knownCondition(c: unknown, depth = 0): boolean {
  if (typeof c !== 'object' || c === null || depth > 6) return false;
  const x = c as { op?: unknown; args?: unknown; when?: unknown };
  if (typeof x.op !== 'string' || !CONDITION_OPS.has(x.op)) return false;
  if (x.op === 'any' || x.op === 'all')
    return (
      Array.isArray(x.args) &&
      x.args.length > 0 &&
      x.args.every((a) => knownCondition(a, depth + 1))
    );
  if (x.op === 'sustained') return knownCondition(x.when, depth + 1);
  return true;
}

/**
 * A light structural check of a program from the bundle (the full gates ran on the server before
 * publishing). Anything unexpected returns null, and the device keeps the program it shipped with.
 */
export function parseTriageProgram(raw: unknown): TriageProgram | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Partial<TriageProgram>;
  if (p.programVersion !== 'triage-program-1' || typeof p.revision !== 'number') return null;
  if (!Array.isArray(p.rules) || !Array.isArray(p.symptoms) || !Array.isArray(p.sources))
    return null;
  const ok = p.rules.every(
    (r) =>
      typeof r === 'object' &&
      r !== null &&
      typeof r.id === 'string' &&
      (r.level === 'RED' || r.level === 'AMBER') &&
      typeof r.message === 'string' &&
      Array.isArray(r.cites) &&
      r.cites.length > 0 &&
      knownCondition(r.when),
  );
  const tipsOk =
    p.tips === undefined ||
    (Array.isArray(p.tips) &&
      p.tips.every(
        (x) =>
          typeof x === 'object' &&
          x !== null &&
          typeof x.id === 'string' &&
          typeof x.message === 'string' &&
          Array.isArray(x.cites) &&
          x.cites.length > 0 &&
          knownCondition(x.when),
      ));
  const fever =
    tipsOk &&
    ok &&
    p.rules.some(
      (r) => r.level === 'RED' && r.when.op === 'temperatureAtLeast' && r.when.celsius <= FEVER_C,
    );
  return ok && fever ? (p as TriageProgram) : null;
}

/** The newer of two programs (by revision); `fallback` when the candidate is invalid. */
export function newestProgram(fallback: TriageProgram, candidate: unknown): TriageProgram {
  const p = parseTriageProgram(candidate);
  return p !== null && p.revision > fallback.revision ? p : fallback;
}

// ---------- Trends ----------

/** One value per day for the last `n` days ending on `end` (null: no check-in that day). */
export function symptomSeries(
  checkins: readonly CheckIn[],
  symptom: SymptomId,
  end: IsoDate,
  n: number,
): (number | null)[] {
  const days = byDate(checkins);
  return lastDays(end, n).map((d) => {
    const c = days.get(d);
    return c ? worst(c, symptom) : null;
  });
}

export function temperatureSeries(
  checkins: readonly CheckIn[],
  end: IsoDate,
  n: number,
): (number | null)[] {
  const days = byDate(checkins);
  return lastDays(end, n).map((d) => days.get(d)?.temperatureC ?? null);
}

/**
 * Consecutive days with fatigue severity of at least 2 ("moderate"), counted back from `end`
 * (from the day before when there is no check-in on `end` yet).
 */
export function fatigueStreak(checkins: readonly CheckIn[], end: IsoDate): number {
  const days = byDate(checkins);
  let d = days.has(end) ? end : shift(end, -1);
  let n = 0;
  for (;;) {
    const c = days.get(d);
    if (!c || score(c, 'fatigue', 'severity') < 2) return n;
    n++;
    d = shift(d, -1);
  }
}

export interface WeightChange {
  /** The first weight logged in the window, and its day. */
  readonly fromKg: number;
  readonly fromDate: IsoDate;
  /** The latest weight logged in the window, and its day. */
  readonly toKg: number;
  readonly toDate: IsoDate;
  /** Weight lost since the first one, in percent of it (one decimal; negative is a gain). */
  readonly lossPercent: number;
}

export const WEIGHT_WINDOW_DAYS = 30;

/**
 * The change between the first and the latest weight logged in the last `n` days ending on `end`.
 * Null with fewer than two weights.
 */
export function weightChange(
  checkins: readonly CheckIn[],
  end: IsoDate,
  n = WEIGHT_WINDOW_DAYS,
): WeightChange | null {
  const days = byDate(checkins);
  const weighed = lastDays(end, n).flatMap((d) => {
    const w = days.get(d)?.weightKg;
    return w === undefined ? [] : [{ date: d, kg: w }];
  });
  const first = weighed[0];
  const last = weighed.at(-1);
  if (!first || !last || weighed.length < 2) return null;
  return {
    fromKg: first.kg,
    fromDate: first.date,
    toKg: last.kg,
    toDate: last.date,
    lossPercent: round1(((first.kg - last.kg) / first.kg) * 100),
  };
}

// ---------- Fact drift (ECOG) ----------

export interface DriftProposal {
  readonly fact: 'ecog';
  readonly value: number;
  /** Days in the window whose daily activities were limited this much. */
  readonly days: number;
  readonly window: number;
}

export const DRIFT_WINDOW = 7;
export const DRIFT_MIN_DAYS = 5;

/** How much symptoms got in the way of daily activities that day (PRO-CTCAE interference). */
export function activityLimit(c: CheckIn): number {
  return Math.max(
    score(c, 'fatigue', 'interference'),
    score(c, 'pain', 'interference'),
    score(c, 'shortness_of_breath', 'interference'),
  );
}

/**
 * Proposes a higher ECOG when daily activities were limited "quite a bit" (3) on at least five of
 * the last seven days (ECOG 2), or "very much" (4) (ECOG 3). Only a proposal: the patient confirms
 * it, and only a higher value than the one on file is proposed.
 */
export function driftProposals(
  checkins: readonly CheckIn[],
  end: IsoDate,
  currentEcog: number | undefined,
): DriftProposal[] {
  const days = byDate(checkins);
  const limits = lastDays(end, DRIFT_WINDOW).flatMap((d) => {
    const c = days.get(d);
    return c ? [activityLimit(c)] : [];
  });
  const at3 = limits.filter((l) => l >= 3).length;
  const at4 = limits.filter((l) => l >= 4).length;
  const proposal =
    at4 >= DRIFT_MIN_DAYS
      ? { value: 3, days: at4 }
      : at3 >= DRIFT_MIN_DAYS
        ? { value: 2, days: at3 }
        : null;
  if (!proposal || (currentEcog !== undefined && currentEcog >= proposal.value)) return [];
  return [{ fact: 'ecog', value: proposal.value, days: proposal.days, window: DRIFT_WINDOW }];
}

// ---------- Weekly Symptom Story ----------

export interface StorySymptom {
  readonly symptom: SymptomId;
  /** Worst rating per day (null: no check-in). */
  readonly values: readonly (number | null)[];
  readonly worst: number;
  /** Days rated 2 ("moderate") or more. */
  readonly daysAtLeast2: number;
}

export interface SymptomStory {
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly days: readonly IsoDate[];
  readonly logged: number;
  /** Symptoms rated above 0 at least once, worst first. */
  readonly symptoms: readonly StorySymptom[];
  readonly temperature: {
    readonly values: readonly (number | null)[];
    readonly max: number | null;
    readonly feverDays: number;
  };
  readonly red: number;
  readonly amber: number;
}

export function symptomStory(
  checkins: readonly CheckIn[],
  end: IsoDate,
  n = DRIFT_WINDOW,
): SymptomStory {
  const days = lastDays(end, n);
  const map = byDate(checkins);
  const inWeek = days.flatMap((d) => {
    const c = map.get(d);
    return c ? [c] : [];
  });
  const symptoms = SYMPTOMS.map((symptom) => {
    const values = symptomSeries(checkins, symptom, end, n);
    const rated = values.filter((v): v is number => v !== null);
    return {
      symptom,
      values,
      worst: Math.max(0, ...rated),
      daysAtLeast2: rated.filter((v) => v >= 2).length,
    };
  })
    .filter((s) => s.worst > 0)
    .sort((a, b) => b.worst - a.worst || b.daysAtLeast2 - a.daysAtLeast2);
  const temps = temperatureSeries(checkins, end, n);
  const measured = temps.filter((t): t is number => t !== null);
  return {
    from: days[0] ?? end,
    to: end,
    days,
    logged: inWeek.length,
    symptoms,
    temperature: {
      values: temps,
      max: measured.length > 0 ? Math.max(...measured) : null,
      feverDays: measured.filter((t) => tenths(t) >= tenths(FEVER_C)).length,
    },
    red: inWeek.filter((c) => c.triage?.level === 'RED').length,
    amber: inWeek.filter((c) => c.triage?.level === 'AMBER').length,
  };
}
