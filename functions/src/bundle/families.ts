// Trial families (TRI-08): near-duplicate trials grouped so ten similar listings read as one family
// with ten options. Deterministic, no AI: two trials are in one family when they test the same set
// of treatments (drug classes from the bundled RxNorm-based drug table, or the drug's own name when
// the table does not know it), for the same cancers, in overlapping phases.
import { createHash } from 'node:crypto';
import { enFacts } from '../../../apps/web/src/application/i18n/catalogs/enFacts';
import { findDrug, primaryClass } from '../../../apps/web/src/records/drugs';
import type { RegistryIntervention } from '@inclusion/trials';

export interface FamilyInput {
  readonly nctId: string;
  readonly scope: readonly string[];
  readonly phase: readonly string[];
  /** The registry record's interventions (type and name). */
  readonly interventions: readonly Pick<RegistryIntervention, 'type' | 'name'>[];
}

export interface Family {
  readonly id: string;
  readonly label?: string;
  readonly size: number;
}

/** Intervention types that are treatments; procedures, devices, behavioural arms and so on are not. */
const TREATMENT_TYPES = new Set(['DRUG', 'BIOLOGICAL', 'COMBINATION_PRODUCT', 'GENETIC']);
/** Comparators that say nothing about what a trial tests. */
const NOT_A_TREATMENT =
  /\b(placebos?|saline|vehicle|sham|standard[- ]of[- ]care|usual care|best supportive care|(physician|investigator|doctor)'?s'? choice)\b/i;

const CLASS_LABELS = enFacts.values as Readonly<Record<string, string>>;
const MAX_LABEL = 200;

/** A drug name reduced to its words: "Dato-DXd (DS-1062a) 6 mg/kg IV" → "dato-dxd". */
export function normalizeDrugName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[®™]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(mg|g|mcg|µg|ml|mg\/kg|mg\/m2|units?|iu)\b.*$/i, ' ')
    .replace(/[^a-z0-9-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Treatment {
  readonly key: string;
  readonly label: string;
}

function treatmentOf(i: Pick<RegistryIntervention, 'type' | 'name'>): Treatment | undefined {
  if (i.type !== undefined && !TREATMENT_TYPES.has(i.type.toUpperCase())) return undefined;
  if (NOT_A_TREATMENT.test(i.name)) return undefined;
  const drug = findDrug(i.name);
  if (drug !== undefined) {
    const cls = primaryClass(drug);
    return { key: `class:${cls}`, label: CLASS_LABELS[cls] ?? cls };
  }
  const name = normalizeDrugName(i.name);
  return name === '' ? undefined : { key: `drug:${name}`, label: i.name.trim() };
}

/** The family key of one trial, or undefined when it tests nothing the grouping can name. */
export function familyKey(t: FamilyInput): { key: string; labels: string[] } | undefined {
  const byKey = new Map<string, string>();
  for (const i of t.interventions) {
    const tr = treatmentOf(i);
    if (tr !== undefined && !byKey.has(tr.key)) byKey.set(tr.key, tr.label);
  }
  if (byKey.size === 0 || t.scope.length === 0) return undefined;
  const keys = [...byKey.keys()].sort();
  return {
    key: `${[...t.scope].sort().join('+')}|${keys.join('+')}`,
    labels: keys.map((k) => byKey.get(k) ?? k),
  };
}

const PHASE_ORDER = ['EARLY_PHASE1', 'PHASE1', 'PHASE2', 'PHASE3', 'PHASE4', 'NA'];

/**
 * Groups trials into families of two or more. A family's ID is a short hash of what its members
 * share and of its earliest phase, so it stays the same as members join or leave.
 */
export function groupFamilies(trials: readonly FamilyInput[]): Map<string, Family> {
  const buckets = new Map<string, { labels: string[]; members: FamilyInput[] }>();
  for (const t of [...trials].sort((a, b) => a.nctId.localeCompare(b.nctId))) {
    const k = familyKey(t);
    if (k === undefined) continue;
    const b = buckets.get(k.key) ?? { labels: k.labels, members: [] };
    b.members.push(t);
    buckets.set(k.key, b);
  }

  const out = new Map<string, Family>();
  for (const [key, { labels, members }] of buckets) {
    if (members.length < 2) continue;
    // Union-find over shared phases: P1, P1/P2 and P2 trials of the same drugs are one family.
    const parent = members.map((_, i) => i);
    const root = (i: number): number => {
      let r = i;
      while (parent[r] !== r) r = parent[r] as number;
      return r;
    };
    const byPhase = new Map<string, number>();
    members.forEach((m, i) => {
      for (const p of m.phase) {
        const j = byPhase.get(p);
        if (j === undefined) byPhase.set(p, i);
        else parent[root(i)] = root(j);
      }
    });
    const groups = new Map<number, FamilyInput[]>();
    members.forEach((m, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), m]));
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const earliest = PHASE_ORDER.find((p) => group.some((m) => m.phase.includes(p))) ?? 'NA';
      const id = `fam-${createHash('sha256').update(`${key}|${earliest}`).digest('hex').slice(0, 12)}`;
      const label = labels.join(' + ').slice(0, MAX_LABEL);
      for (const m of group) out.set(m.nctId, { id, label, size: group.length });
    }
  }
  return out;
}
