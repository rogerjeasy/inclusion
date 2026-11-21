// Results Before the Call (RBC-02/03): the deterministic half. Which incoming results are new to the
// vault, how a lab moved against the patient's own history and the lab's reference range, and which
// trial doors a new value opens or closes. Pure: no clock, no model, no I/O. Mirrored in Kotlin and
// Swift and checked by packages/conformance/results.
import type { IsoDate } from '../engine/dates';
import { screen } from '../engine/screen';
import type {
  CriteriaProgram,
  Facts,
  Group,
  ScreenInput,
  TrialResult,
  Verdict,
  Verdicts,
} from '../engine/types';
import { publicTest, testForFact, type TestCategory } from './tests';

/** One coded lab value, as a record states it. Private: it stays on the device. */
export interface LabValue {
  /** PUBLIC_TESTS id (anc, cea, …). */
  readonly code: string;
  readonly value: number;
  /** The lab's unit, as written. */
  readonly unit: string;
  readonly date: IsoDate;
  /** The lab's own reference range, when it sent one. */
  readonly low?: number;
  readonly high?: number;
  /** The FHIR resource it came from, e.g. "Observation/cbc-1". */
  readonly ref?: string;
}

export type ReportKind = 'IMAGING' | 'PATHOLOGY';

/** One narrative report (radiology or pathology). The text stays on the device. */
export interface NarrativeReport {
  readonly kind: ReportKind;
  /** PUBLIC_TESTS id of the report kind (ct, mri, pet, pathology). */
  readonly code: string;
  readonly title: string;
  readonly date: IsoDate;
  readonly text: string;
  readonly ref?: string;
}

/** What the vault already holds: every lab value seen and every report seen (by key). */
export interface HeldResults {
  readonly labs: readonly LabValue[];
  readonly reports: readonly Pick<NarrativeReport, 'kind' | 'code' | 'title' | 'date'>[];
  /** FHIR references the vault already holds (facts' sources and earlier results). */
  readonly refs: readonly string[];
}

export interface ResultsDiff {
  /** New to the vault and at least as recent as anything held for the same test. */
  readonly newLabs: readonly LabValue[];
  /** New to the vault but older than what it holds: kept for the trend, not announced. */
  readonly backfillLabs: readonly LabValue[];
  readonly newReports: readonly NarrativeReport[];
  readonly backfillReports: readonly NarrativeReport[];
  /** Incoming items the vault already held. */
  readonly duplicates: number;
}

/** Rounds to 4 decimals the same way on every platform (half up). */
export const round4 = (x: number): number => Math.floor(x * 10_000 + 0.5) / 10_000;

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

export const labKey = (l: Pick<LabValue, 'code' | 'date' | 'value'>): string =>
  `${l.code}|${l.date}|${round4(l.value)}`;

export const reportKey = (r: Pick<NarrativeReport, 'kind' | 'date' | 'title'>): string =>
  `${r.kind}|${r.date}|${squash(r.title)}`;

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Diffs incoming results against what the vault holds. An item is a duplicate when its key or its
 * FHIR reference is already held (or appeared earlier in the same delivery). A new item older than
 * the newest held item of the same test (or report kind) is backfill. Sorted newest first.
 */
export function diffResults(
  held: HeldResults,
  incoming: { readonly labs: readonly LabValue[]; readonly reports: readonly NarrativeReport[] },
): ResultsDiff {
  const keys = new Set(held.labs.map(labKey));
  const refs = new Set(held.refs);
  for (const l of held.labs) if (l.ref) refs.add(l.ref);
  const latest = new Map<string, string>();
  for (const l of held.labs)
    if (cmp(l.date, latest.get(l.code) ?? '') > 0) latest.set(l.code, l.date);
  let duplicates = 0;
  const newLabs: LabValue[] = [];
  const backfillLabs: LabValue[] = [];
  for (const l of incoming.labs) {
    const k = labKey(l);
    if (keys.has(k) || (l.ref !== undefined && refs.has(l.ref))) {
      duplicates++;
      continue;
    }
    keys.add(k);
    if (l.ref !== undefined) refs.add(l.ref);
    const last = latest.get(l.code);
    (last !== undefined && cmp(l.date, last) < 0 ? backfillLabs : newLabs).push(l);
  }
  const rKeys = new Set(held.reports.map(reportKey));
  const rLatest = new Map<string, string>();
  for (const r of held.reports)
    if (cmp(r.date, rLatest.get(r.kind) ?? '') > 0) rLatest.set(r.kind, r.date);
  const newReports: NarrativeReport[] = [];
  const backfillReports: NarrativeReport[] = [];
  for (const r of incoming.reports) {
    const k = reportKey(r);
    if (rKeys.has(k) || (r.ref !== undefined && refs.has(r.ref))) {
      duplicates++;
      continue;
    }
    rKeys.add(k);
    if (r.ref !== undefined) refs.add(r.ref);
    const last = rLatest.get(r.kind);
    (last !== undefined && cmp(r.date, last) < 0 ? backfillReports : newReports).push(r);
  }
  const byLab = (a: LabValue, b: LabValue) => cmp(b.date, a.date) || cmp(a.code, b.code);
  const byReport = (a: NarrativeReport, b: NarrativeReport) =>
    cmp(b.date, a.date) || cmp(squash(a.title), squash(b.title));
  return {
    newLabs: newLabs.sort(byLab),
    backfillLabs: backfillLabs.sort(byLab),
    newReports: newReports.sort(byReport),
    backfillReports: backfillReports.sort(byReport),
    duplicates,
  };
}

// ---------- Trends ----------

export type RangeFlag = 'LOW' | 'HIGH' | 'IN_RANGE' | 'NO_RANGE';

export interface TrendPoint {
  readonly date: IsoDate;
  readonly value: number;
  readonly flag: RangeFlag;
}

export interface ChangeLine {
  readonly kind: 'FIRST' | 'UP' | 'DOWN' | 'SAME';
  readonly to: number;
  readonly toDate: IsoDate;
  readonly from?: number;
  readonly fromDate?: IsoDate;
  /** to − from, rounded to 4 decimals. */
  readonly delta?: number;
  /** Moved into or out of the lab's range between the two values. */
  readonly range: 'BACK_IN_RANGE' | 'OUT_OF_RANGE' | 'NONE';
}

export interface Trend {
  readonly code: string;
  readonly unit: string;
  readonly points: readonly TrendPoint[];
  /** The lab's range from the newest value that carried one. */
  readonly range: { readonly low?: number; readonly high?: number } | null;
  readonly change: ChangeLine | null;
}

export const MAX_TREND_POINTS = 24;

export function flagOf(l: Pick<LabValue, 'value' | 'low' | 'high'>): RangeFlag {
  if (l.low === undefined && l.high === undefined) return 'NO_RANGE';
  if (l.low !== undefined && l.value < l.low) return 'LOW';
  if (l.high !== undefined && l.value > l.high) return 'HIGH';
  return 'IN_RANGE';
}

/**
 * One test's history, oldest first: one point per date (the last value given for that date wins),
 * at most MAX_TREND_POINTS, and the "what changed since last time" line from the last two points.
 */
export function trendOf(history: readonly LabValue[], code: string): Trend {
  const byDate = new Map<string, LabValue>();
  for (const l of history) if (l.code === code) byDate.set(l.date, l);
  const values = [...byDate.values()].sort((a, b) => cmp(a.date, b.date)).slice(-MAX_TREND_POINTS);
  const points = values.map((l) => ({ date: l.date, value: l.value, flag: flagOf(l) }));
  const withRange = [...values].reverse().find((l) => l.low !== undefined || l.high !== undefined);
  const range = withRange
    ? {
        ...(withRange.low !== undefined && { low: withRange.low }),
        ...(withRange.high !== undefined && { high: withRange.high }),
      }
    : null;
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  let change: ChangeLine | null = null;
  if (last && !prev) change = { kind: 'FIRST', to: last.value, toDate: last.date, range: 'NONE' };
  if (last && prev) {
    const delta = round4(last.value - prev.value);
    const out = (f: RangeFlag) => f === 'LOW' || f === 'HIGH';
    change = {
      kind: delta > 0 ? 'UP' : delta < 0 ? 'DOWN' : 'SAME',
      to: last.value,
      toDate: last.date,
      from: prev.value,
      fromDate: prev.date,
      delta,
      range:
        out(prev.flag) && last.flag === 'IN_RANGE'
          ? 'BACK_IN_RANGE'
          : prev.flag === 'IN_RANGE' && out(last.flag)
            ? 'OUT_OF_RANGE'
            : 'NONE',
    };
  }
  return { code, unit: values[values.length - 1]?.unit ?? '', points, range, change };
}

// ---------- Door changes ----------

export interface ResultDoor {
  readonly nctId: string;
  readonly from: Group;
  readonly to: Group;
}

export interface RuleFlips {
  readonly category: TestCategory;
  /** Trials where a rule of this group no longer blocks (it now passes). */
  readonly nowPass: readonly string[];
  /** Trials where a rule of this group now fails. */
  readonly nowFail: readonly string[];
}

export interface ResultDoorChanges {
  /** Not a match before, Possible match or Needs a conversation now. */
  readonly opened: readonly ResultDoor[];
  /** Possible match or Needs a conversation before, Not a match now. */
  readonly closed: readonly ResultDoor[];
  /** Moves between Possible match and Needs a conversation. */
  readonly shifted: readonly ResultDoor[];
  /** Per rule group, the trials whose rules flipped. Groups with no flips are left out. */
  readonly rules: readonly RuleFlips[];
}

const CATEGORY_ORDER: readonly TestCategory[] = [
  'BLOOD_COUNT',
  'KIDNEY',
  'LIVER',
  'HEART',
  'TUMOR_MARKER',
  'IMAGING',
  'PATHOLOGY',
];

function dropVerdicts(
  trials: readonly CriteriaProgram[],
  verdicts: Verdicts,
  changed: ReadonlySet<string>,
): Verdicts {
  const stale = new Set<string>();
  for (const t of trials)
    for (const q of t.soft) if (q.facts.some((f) => changed.has(f))) stale.add(q.qhash);
  const out: Record<string, Verdict> = {};
  for (const [k, v] of Object.entries(verdicts)) if (!stale.has(k)) out[k] = v;
  return out;
}

/**
 * Screens before and after new values (the same engine, so the same rules), and reports the doors
 * that opened or closed and, per test group, the trials whose rules flipped. `changed` lists the
 * facts the new values set; cached soft verdicts that read them are dropped, as on any edit.
 */
export function resultDoorChanges(
  input: ScreenInput,
  next: Facts,
  changed: readonly string[],
): ResultDoorChanges {
  const changedSet = new Set(changed);
  const before = screen(input);
  const after = screen({
    ...input,
    facts: next,
    verdicts: dropVerdicts(input.trials, input.verdicts, changedSet),
  });
  const afterById = new Map<string, TrialResult>(after.trials.map((t) => [t.nctId, t]));
  const opened: ResultDoor[] = [];
  const closed: ResultDoor[] = [];
  const shifted: ResultDoor[] = [];
  const pass = new Map<TestCategory, Set<string>>();
  const fail = new Map<TestCategory, Set<string>>();
  const add = (m: Map<TestCategory, Set<string>>, c: TestCategory, id: string) =>
    m.set(c, (m.get(c) ?? new Set<string>()).add(id));
  for (const b of before.trials) {
    const a = afterById.get(b.nctId);
    if (!a) continue;
    if (a.group !== b.group) {
      const door = { nctId: b.nctId, from: b.group, to: a.group };
      if (a.group === 'NOT_A_MATCH') closed.push(door);
      else if (b.group === 'NOT_A_MATCH') opened.push(door);
      else shifted.push(door);
    }
    const prior = new Map(b.criteria.map((c) => [c.id, c]));
    for (const c of a.criteria) {
      const p = prior.get(c.id);
      if (!p) continue;
      for (const f of c.facts) {
        if (!changedSet.has(f)) continue;
        const category = testForFact(f)?.category;
        if (!category) continue;
        if (p.outcome !== 'PASS' && c.outcome === 'PASS') add(pass, category, b.nctId);
        if (p.outcome !== 'FAIL' && c.outcome === 'FAIL') add(fail, category, b.nctId);
      }
    }
  }
  const sorted = (s: Set<string> | undefined) => [...(s ?? [])].sort(cmp);
  const byId = (x: ResultDoor, y: ResultDoor) => cmp(x.nctId, y.nctId);
  return {
    opened: opened.sort(byId),
    closed: closed.sort(byId),
    shifted: shifted.sort(byId),
    rules: CATEGORY_ORDER.filter((c) => pass.has(c) || fail.has(c)).map((category) => ({
      category,
      nowPass: sorted(pass.get(category)),
      nowFail: sorted(fail.get(category)),
    })),
  };
}

/** The category a test belongs to, for copy ("blood-count rules"). */
export const categoryOf = (code: string): TestCategory | undefined => publicTest(code)?.category;
