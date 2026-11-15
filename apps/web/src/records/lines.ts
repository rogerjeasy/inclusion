// Treatment Line Reconstructor (REC-09, architecture §2.8): medication records → regimens → lines of
// therapy in the metastatic setting. Deterministic: drugs started close together form one regimen;
// a regimen that starts after the cancer became metastatic counts as a line. The patient sees the
// timeline, can merge or move blocks, and only a confirmed count becomes a fact. Boundaries the
// rules can't be sure of are marked uncertain rather than guessed.
import type { IsoDate } from '../domain';
import { isChemotherapy, type DrugEntry } from './drugs';
import type { Candidate, FactSource } from './facts';

export interface MedicationCourse {
  readonly drug: DrugEntry;
  /** As written in the record. */
  readonly label: string;
  readonly start: IsoDate;
  readonly end?: IsoDate;
  /** Still being taken (FHIR status active). */
  readonly active?: boolean;
  readonly ref?: string;
}

export type Setting = 'METASTATIC' | 'EARLY' | 'UNCERTAIN';

export interface Regimen {
  readonly id: string;
  readonly start: IsoDate;
  /** Undefined while ongoing. */
  readonly end?: IsoDate;
  readonly courses: readonly MedicationCourse[];
  readonly classes: readonly string[];
  readonly setting: Setting;
  /** It starts while the previous regimen was still running: may be a switch or an add-on. */
  readonly uncertain: boolean;
}

export interface Timeline {
  readonly regimens: readonly Regimen[];
  /** Lines in the metastatic setting, or null when any regimen's setting is uncertain. */
  readonly metastaticLines: number | null;
}

/** Drugs that start within this many days of a regimen's first drug join it. */
export const REGIMEN_WINDOW_DAYS = 21;

const day = (iso: IsoDate): number =>
  Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

const uniq = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

function settingOf(start: IsoDate, metastaticSince: IsoDate | undefined): Setting {
  if (metastaticSince === undefined) return 'UNCERTAIN';
  return day(start) >= day(metastaticSince) ? 'METASTATIC' : 'EARLY';
}

function latestEnd(courses: readonly MedicationCourse[]): IsoDate | undefined {
  if (courses.some((c) => c.active === true || c.end === undefined)) return undefined;
  return courses
    .map((c) => c.end as IsoDate)
    .sort()
    .at(-1);
}

function build(
  id: string,
  courses: readonly MedicationCourse[],
  setting: Setting,
  uncertain: boolean,
): Regimen {
  const start = courses.map((c) => c.start).sort()[0] as IsoDate;
  const end = latestEnd(courses);
  return {
    id,
    start,
    ...(end !== undefined && { end }),
    courses,
    classes: uniq(courses.flatMap((c) => c.drug.classes)),
    setting,
    uncertain,
  };
}

export function countLines(regimens: readonly Regimen[]): number | null {
  if (regimens.some((r) => r.setting === 'UNCERTAIN')) return null;
  return regimens.filter((r) => r.setting === 'METASTATIC').length;
}

const timeline = (regimens: Regimen[]): Timeline => ({
  regimens,
  metastaticLines: countLines(regimens),
});

/** Groups medication courses into regimens and places each in the early or metastatic setting. */
export function reconstruct(
  courses: readonly MedicationCourse[],
  metastaticSince?: IsoDate,
): Timeline {
  const sorted = [...courses].sort(
    (a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label),
  );
  const groups: MedicationCourse[][] = [];
  for (const c of sorted) {
    const current = groups.at(-1);
    const first = current?.[0];
    if (current && first && day(c.start) - day(first.start) <= REGIMEN_WINDOW_DAYS) current.push(c);
    else groups.push([c]);
  }
  const regimens: Regimen[] = [];
  groups.forEach((g, i) => {
    const prev = regimens.at(-1);
    const start = g.map((c) => c.start).sort()[0] as IsoDate;
    const overlaps = prev !== undefined && (prev.end === undefined || day(prev.end) > day(start));
    regimens.push(build(`r${i + 1}`, g, settingOf(start, metastaticSince), overlaps));
  });
  return timeline(regimens);
}

/** The patient merges a regimen with the next one (they were one line). */
export function mergeWithNext(t: Timeline, index: number): Timeline {
  const a = t.regimens[index];
  const b = t.regimens[index + 1];
  if (!a || !b) return t;
  const merged = build(a.id, [...a.courses, ...b.courses], a.setting, a.uncertain);
  return timeline([...t.regimens.slice(0, index), merged, ...t.regimens.slice(index + 2)]);
}

/** The patient splits one drug off into its own regimen right after this one. */
export function splitCourse(t: Timeline, index: number, courseIndex: number): Timeline {
  const r = t.regimens[index];
  const c = r?.courses[courseIndex];
  if (!r || !c || r.courses.length < 2) return t;
  const rest = r.courses.filter((_, i) => i !== courseIndex);
  const left = build(r.id, rest, r.setting, r.uncertain);
  const right = build(`${r.id}s${courseIndex}`, [c], r.setting, false);
  const pair = left.start <= right.start ? [left, right] : [right, left];
  return timeline([...t.regimens.slice(0, index), ...pair, ...t.regimens.slice(index + 1)]);
}

/** The patient says whether a regimen was given for metastatic disease. */
export function setSetting(t: Timeline, index: number, setting: Setting): Timeline {
  const r = t.regimens[index];
  if (!r) return t;
  const next = [...t.regimens];
  next[index] = { ...r, setting, uncertain: false };
  return timeline(next);
}

/**
 * Facts from a confirmed timeline. The count is only proposed when no regimen is uncertain; dates
 * come from the latest course start (the last dose date is usually later, so the patient can edit).
 */
export function timelineCandidates(t: Timeline, at: IsoDate): Candidate[] {
  const describe = (r: Regimen): string =>
    `${r.courses.map((c) => c.label).join(' + ')} (${r.start}${r.end ? ` to ${r.end}` : ''})`;
  const source: FactSource = {
    document: 'TREATMENT_TIMELINE',
    date: at,
    quote: t.regimens.map(describe).join('; '),
  };
  const out: Candidate[] = [];
  const all = t.regimens.flatMap((r) => r.courses);
  if (all.length === 0) return out;
  const lastOf = (cs: readonly MedicationCourse[]): IsoDate | undefined =>
    cs
      .map((c) => (c.active === true ? at : (c.end ?? c.start)))
      .sort()
      .at(-1);
  if (t.metastaticLines !== null) {
    out.push({
      id: 'prior_lines_metastatic',
      value: t.metastaticLines,
      method: 'DETERMINISTIC',
      source,
    });
  }
  out.push({
    id: 'prior_therapy_classes',
    value: uniq(all.flatMap((c) => c.drug.classes)),
    method: 'DETERMINISTIC',
    source,
  });
  const last = lastOf(all);
  if (last)
    out.push({ id: 'last_systemic_therapy_date', value: last, method: 'DETERMINISTIC', source });
  const chemo = lastOf(all.filter((c) => isChemotherapy(c.drug)));
  if (chemo)
    out.push({ id: 'last_chemotherapy_date', value: chemo, method: 'DETERMINISTIC', source });
  return out;
}
