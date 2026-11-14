// Transparent ranking (architecture §9.4, MAT-10): a published, deterministic sort key.
// Sponsors and funding are not in the input type, so they cannot affect the order (I8).
import type { CriteriaProgram, Group, Phase, TrialResult } from './types';

const GROUP_RANK: Readonly<Record<Group, number>> = {
  POSSIBLE_MATCH: 0,
  NEEDS_CONVERSATION: 1,
  NOT_A_MATCH: 2,
};

/** Phase 3 → 2 → 1/2 → 1, then early phase 1, phase 4 and not applicable. */
export function phaseRank(phases: readonly Phase[]): number {
  const has = (p: Phase): boolean => phases.includes(p);
  if (has('PHASE3')) return 0;
  if (has('PHASE2')) return has('PHASE1') ? 2 : 1;
  if (has('PHASE1')) return 3;
  if (has('EARLY_PHASE1')) return 4;
  if (has('PHASE4')) return 5;
  return 6;
}

/** YYYY-MM or YYYY-MM-DD, normalized to YYYY-MM-DD so it sorts as text; null if absent. */
function startKey(start: string | undefined): string | null {
  if (typeof start !== 'string') return null;
  if (/^\d{4}-\d{2}$/.test(start)) return `${start}-01`;
  return /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : null;
}

/** Ordinal (code-unit) comparison, identical on every platform. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareRanked(
  a: TrialResult,
  b: TrialResult,
  programs: ReadonlyMap<string, CriteriaProgram>,
): number {
  const pa = programs.get(a.nctId);
  const pb = programs.get(b.nctId);
  const byGroup = GROUP_RANK[a.group] - GROUP_RANK[b.group];
  if (byGroup !== 0) return byGroup;
  const byOpen = a.openKey.length - b.openKey.length;
  if (byOpen !== 0) return byOpen;
  if (a.distanceKm !== b.distanceKm) {
    if (a.distanceKm === null) return 1;
    if (b.distanceKm === null) return -1;
    return a.distanceKm - b.distanceKm;
  }
  const byPhase = phaseRank(pa?.phase ?? []) - phaseRank(pb?.phase ?? []);
  if (byPhase !== 0) return byPhase;
  const bySites = b.sitesInRadius - a.sitesInRadius;
  if (bySites !== 0) return bySites;
  const sa = startKey(pa?.startDate);
  const sb = startKey(pb?.startDate);
  if (sa !== sb) {
    if (sa === null) return 1;
    if (sb === null) return -1;
    return compareText(sb, sa);
  }
  return compareText(a.nctId, b.nctId);
}

/** Trials by NCT ID, keeping the first copy of a duplicate (as `screen` does). */
export function indexTrials<T extends { readonly nctId: string }>(
  trials: readonly T[],
): Map<string, T> {
  const byId = new Map<string, T>();
  for (const t of trials) if (!byId.has(t.nctId)) byId.set(t.nctId, t);
  return byId;
}
