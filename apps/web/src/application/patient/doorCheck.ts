// Door Check (MAT-08): "what would starting this treatment do to my trial options?" The drug the
// oncologist suggested is mapped to its class with the bundled RxNorm-based table, the engine re-runs
// every trial against a hypothetical copy of the facts, and the difference is shown with the exact
// criterion wording. Deterministic, instant and offline. Framed as a question for the oncologist.
import { doorCheck, type CriteriaProgram, type DoorChange, type ScreenInput } from '../../domain';
import { findDrug, primaryClass } from '../../records/drugs';

export interface DoorCheckItem {
  readonly nctId: string;
  readonly title: string;
  /** Registry wording of the criteria responsible. */
  readonly spans: readonly string[];
}

export interface DoorCheckSummary {
  /** What the patient typed or picked, or the class name. */
  readonly label: string;
  readonly therapyClass: string;
  readonly closes: readonly DoorCheckItem[];
  readonly opens: readonly DoorCheckItem[];
  /** Possible match ↔ Needs a conversation. */
  readonly shifts: number;
  /** How many trials were possible or needed a conversation before. */
  readonly before: number;
}

export type DoorCheckQuery =
  | { readonly kind: 'drug'; readonly text: string }
  | { readonly kind: 'class'; readonly therapyClass: string };

export function resolveTherapyClass(
  q: DoorCheckQuery,
): { label: string; therapyClass: string } | null {
  if (q.kind === 'class') return { label: q.therapyClass, therapyClass: q.therapyClass };
  const drug = findDrug(q.text);
  return drug ? { label: drug.name, therapyClass: primaryClass(drug) } : null;
}

export function runDoorCheck(
  input: ScreenInput,
  programs: readonly CriteriaProgram[],
  q: DoorCheckQuery,
  /** Trials that are a possible match or need a conversation today. */
  currentOpen: number,
  newMetastaticLine = true,
): DoorCheckSummary | null {
  const resolved = resolveTherapyClass(q);
  if (!resolved) return null;
  const r = doorCheck(input, { therapyClass: resolved.therapyClass, newMetastaticLine });
  const byId = new Map(programs.map((p) => [p.nctId, p]));
  const item = (c: DoorChange): DoorCheckItem => {
    const p = byId.get(c.nctId);
    const spans = (p?.hard ?? []).filter((h) => c.criteria.includes(h.id)).map((h) => h.span);
    return { nctId: c.nctId, title: p?.title ?? c.nctId, spans };
  };
  // The simulator drops cached AI verdicts that depend on the changed facts, so a trial excluded by
  // such a verdict reappears as "unknown". That is not a door opening: only count changes where
  // every criterion responsible is a deterministic rule the engine re-evaluated.
  const deterministic = (c: DoorChange): boolean => {
    const hard = new Set((byId.get(c.nctId)?.hard ?? []).map((h) => h.id));
    return c.criteria.length > 0 && c.criteria.every((id) => hard.has(id));
  };
  return {
    label: resolved.label,
    therapyClass: resolved.therapyClass,
    closes: r.closes.filter(deterministic).map(item),
    opens: r.opens.filter(deterministic).map(item),
    shifts: r.shifts.length,
    before: currentOpen,
  };
}
