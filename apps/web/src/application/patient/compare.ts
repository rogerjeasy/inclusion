// Compare trials (MAT-12): two or three trials side by side. Deterministic, on the device: burden,
// distance, phase, how many rules fit, and which facts are still open. No ranking or score: the
// table only lines up what each trial already shows on its own page.
import type {
  BurdenItem,
  CriteriaProgram,
  Group,
  Phase,
  ScreeningResults,
  TrialResult,
} from '../../domain';
import { haversineKm } from '../../domain';

/** How many trials fit side by side and stay readable on a phone. */
export const MAX_COMPARE = 3;

export interface CompareLocation {
  readonly lat: number;
  readonly lon: number;
}

export interface CompareColumn {
  readonly nctId: string;
  readonly title: string;
  readonly phase: readonly Phase[];
  /** null before the patient has screened (or when the trial was filtered out). */
  readonly group: Group | null;
  /** Distance to the nearest recruiting site, km, rounded; null without a location. */
  readonly nearestKm: number | null;
  readonly recruitingSites: number;
  readonly burden: Readonly<Record<string, BurdenItem | undefined>>;
  readonly pass: number;
  readonly fail: number;
  readonly open: number;
  /** Facts that would settle this trial's open criteria, most-cited first. */
  readonly openFacts: readonly string[];
  readonly lastUpdated: string | null;
  /** The listing has not been updated for over a year (TRI-07). */
  readonly stale: boolean;
}

const STALE_MS = 365 * 86_400_000;

/** Keeps the first MAX_COMPARE distinct, known IDs, in the order given. */
export function pickCompare(
  ids: readonly string[],
  known: ReadonlyMap<string, CriteriaProgram>,
): string[] {
  const out: string[] = [];
  for (const id of ids) {
    if (out.length === MAX_COMPARE) break;
    if (known.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Adds or removes one trial, never above MAX_COMPARE. */
export function toggleCompare(ids: readonly string[], nctId: string): string[] {
  if (ids.includes(nctId)) return ids.filter((x) => x !== nctId);
  return ids.length >= MAX_COMPARE ? [...ids] : [...ids, nctId];
}

function nearestRecruitingKm(p: CriteriaProgram, at: CompareLocation | null): number | null {
  if (!at) return null;
  let best: number | null = null;
  for (const s of p.sites) {
    if (s.status !== 'RECRUITING') continue;
    const km = haversineKm(at.lat, at.lon, s.lat, s.lon);
    if (best === null || km < best) best = km;
  }
  return best === null ? null : Math.round(best);
}

function openFactsOf(r: TrialResult | undefined): string[] {
  if (!r) return [];
  const count = new Map<string, number>();
  for (const c of r.criteria) {
    if (c.outcome !== 'OPEN') continue;
    for (const f of c.unknownFacts) count.set(f, (count.get(f) ?? 0) + 1);
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([f]) => f);
}

export function compareColumns(
  ids: readonly string[],
  programs: ReadonlyMap<string, CriteriaProgram>,
  results: ScreeningResults | null,
  at: CompareLocation | null,
  now: string,
): CompareColumn[] {
  const byId = new Map(results?.trials.map((r) => [r.nctId, r]) ?? []);
  const today = Date.parse(now);
  return pickCompare(ids, programs).map((id) => {
    const p = programs.get(id) as CriteriaProgram;
    const r = byId.get(id);
    const crit = r?.criteria ?? [];
    const updated = p.lastUpdated ? Date.parse(p.lastUpdated) : NaN;
    return {
      nctId: id,
      title: p.title,
      phase: p.phase,
      group: r?.group ?? null,
      nearestKm: nearestRecruitingKm(p, at),
      recruitingSites: p.sites.filter((s) => s.status === 'RECRUITING').length,
      burden: Object.fromEntries(p.burden.map((b) => [b.item, b])),
      pass: crit.filter((c) => c.outcome === 'PASS').length,
      fail: crit.filter((c) => c.outcome === 'FAIL').length,
      open: crit.filter((c) => c.outcome === 'OPEN').length,
      openFacts: openFactsOf(r),
      lastUpdated: p.lastUpdated ?? null,
      stale: Number.isFinite(updated) && Number.isFinite(today) && today - updated > STALE_MS,
    };
  });
}

/** Trials worth offering for comparison: saved first, then the ranked open results. */
export function compareCandidates(
  saved: readonly string[],
  results: ScreeningResults | null,
  programs: ReadonlyMap<string, CriteriaProgram>,
): string[] {
  const ranked = results?.ranking ?? [];
  return pickAll([...saved, ...ranked], programs);
}

function pickAll(ids: readonly string[], known: ReadonlyMap<string, CriteriaProgram>): string[] {
  const out: string[] = [];
  for (const id of ids) if (known.has(id) && !out.includes(id)) out.push(id);
  return out;
}
