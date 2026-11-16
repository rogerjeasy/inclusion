// Browse without records (TRI-09): every compiled trial, filtered on the device by cancer type,
// phase, distance and burden. Nothing about the person is needed or used; the filters run over
// the public bundle that everyone downloads (PRV-06).
import { haversineKm, type CriteriaProgram, type Phase } from '../../domain';

export const BROWSE_CANCERS = ['BREAST', 'NSCLC'] as const;
export type BrowseCancer = (typeof BROWSE_CANCERS)[number];
export const BROWSE_PHASES = ['PHASE1', 'PHASE2', 'PHASE3'] as const;
export type BrowsePhase = (typeof BROWSE_PHASES)[number];
export type BrowseSort = 'DISTANCE' | 'UPDATED' | 'PHASE';

export interface BrowseFilters {
  readonly query: string;
  readonly cancer: BrowseCancer | null;
  readonly phase: BrowsePhase | null;
  /** Only trials with a recruiting site within this many km of `near`. */
  readonly withinKm: number | null;
  /** The registry states there is no placebo. */
  readonly noPlacebo: boolean;
  /** The registry states no new biopsy is needed (not required or optional). */
  readonly noNewBiopsy: boolean;
  readonly sort: BrowseSort;
}

export const DEFAULT_BROWSE: BrowseFilters = {
  query: '',
  cancer: null,
  phase: null,
  withinKm: null,
  noPlacebo: false,
  noNewBiopsy: false,
  sort: 'UPDATED',
};

export interface BrowseItem {
  readonly program: CriteriaProgram;
  /** Nearest recruiting site, km; null without a location. */
  readonly nearestKm: number | null;
  readonly recruitingSites: number;
}

export interface Point {
  readonly lat: number;
  readonly lon: number;
}

const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "Phase 1/2" counts as both phase 1 and phase 2; early phase 1 counts as phase 1. */
function hasPhase(phases: readonly Phase[], wanted: BrowsePhase): boolean {
  return phases.some((p) => p === wanted || (wanted === 'PHASE1' && p === 'EARLY_PHASE1'));
}

const PHASE_ORDER: Readonly<Record<Phase, number>> = {
  EARLY_PHASE1: 1,
  PHASE1: 2,
  PHASE2: 3,
  PHASE3: 4,
  PHASE4: 5,
  NA: 0,
};

function nearest(p: CriteriaProgram, at: Point | null): number | null {
  if (!at) return null;
  let best: number | null = null;
  for (const s of p.sites) {
    if (s.status !== 'RECRUITING') continue;
    const km = haversineKm(at.lat, at.lon, s.lat, s.lon);
    if (best === null || km < best) best = km;
  }
  return best;
}

function matchesQuery(p: CriteriaProgram, words: readonly string[]): boolean {
  if (words.length === 0) return true;
  const hay = fold(
    [p.nctId, p.title, p.plainSummary, ...p.sites.flatMap((s) => [s.city, s.state ?? ''])].join(
      ' ',
    ),
  );
  return words.every((w) => hay.includes(w));
}

export function browseTrials(
  programs: readonly CriteriaProgram[],
  f: BrowseFilters,
  near: Point | null,
): BrowseItem[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  const out: BrowseItem[] = [];
  for (const p of programs) {
    if (f.cancer && !p.scope.includes(f.cancer)) continue;
    if (f.phase && !hasPhase(p.phase, f.phase)) continue;
    if (!matchesQuery(p, words)) continue;
    const burden = new Map(p.burden.map((b) => [b.item, b.value]));
    if (f.noPlacebo && burden.get('PLACEBO') !== 'NO') continue;
    if (f.noNewBiopsy && !['NOT_REQUIRED', 'OPTIONAL'].includes(burden.get('NEW_BIOPSY') ?? ''))
      continue;
    const km = nearest(p, near);
    if (f.withinKm !== null && near && (km === null || km > f.withinKm)) continue;
    out.push({
      program: p,
      nearestKm: km === null ? null : Math.round(km),
      recruitingSites: p.sites.filter((s) => s.status === 'RECRUITING').length,
    });
  }
  const byId = (a: BrowseItem, b: BrowseItem) => a.program.nctId.localeCompare(b.program.nctId);
  const updated = (a: BrowseItem) => a.program.lastUpdated ?? '';
  const phase = (a: BrowseItem) => Math.max(0, ...a.program.phase.map((p) => PHASE_ORDER[p]));
  return out.sort((a, b) => {
    if (f.sort === 'DISTANCE' && near) {
      const d = (a.nearestKm ?? Infinity) - (b.nearestKm ?? Infinity);
      if (d !== 0 && Number.isFinite(d)) return d;
      if (a.nearestKm === null && b.nearestKm !== null) return 1;
      if (b.nearestKm === null && a.nearestKm !== null) return -1;
    }
    if (f.sort === 'PHASE') {
      const d = phase(b) - phase(a);
      if (d !== 0) return d;
    }
    return updated(b).localeCompare(updated(a)) || byId(a, b);
  });
}

/** Reads filters from a URL query string, ignoring anything unknown. */
export function parseBrowse(params: URLSearchParams): BrowseFilters {
  const cancer = params.get('cancer');
  const phase = params.get('phase');
  const within = Number(params.get('within'));
  const sort = params.get('sort');
  return {
    query: (params.get('q') ?? '').slice(0, 100),
    cancer: (BROWSE_CANCERS as readonly string[]).includes(cancer ?? '')
      ? (cancer as BrowseCancer)
      : null,
    phase: (BROWSE_PHASES as readonly string[]).includes(phase ?? '')
      ? (phase as BrowsePhase)
      : null,
    withinKm: Number.isFinite(within) && within > 0 && within <= 5000 ? within : null,
    noPlacebo: params.get('noPlacebo') === '1',
    noNewBiopsy: params.get('noBiopsy') === '1',
    sort: sort === 'DISTANCE' || sort === 'PHASE' ? sort : 'UPDATED',
  };
}

/** The inverse of parseBrowse; defaults are left out so URLs stay short. */
export function browseParams(f: BrowseFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.query.trim()) out.q = f.query;
  if (f.cancer) out.cancer = f.cancer;
  if (f.phase) out.phase = f.phase;
  if (f.withinKm !== null) out.within = String(f.withinKm);
  if (f.noPlacebo) out.noPlacebo = '1';
  if (f.noNewBiopsy) out.noBiopsy = '1';
  if (f.sort !== 'UPDATED') out.sort = f.sort;
  return out;
}
