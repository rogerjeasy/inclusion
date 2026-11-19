// Fact Forge (REC-06, REC-10, architecture §6.3): one fact per facts-onc-1 ID, each with its value,
// status, method and source. Record adapters, the note reader and the patient propose candidates;
// the forge merges them. Only CONFIRMED facts ever reach the engine, so an unconfirmed extraction
// behaves exactly like an unknown fact. The patient is the authority: a value they entered or
// confirmed is never overwritten by a record, only flagged when a record disagrees.
import { expandSet, factDef, FACTS, type FactInput, type Facts, type IsoDate } from '../domain';

export type FactStatus = 'CONFIRMED' | 'EXTRACTED';
export type FactMethod = 'DETERMINISTIC' | 'DEVICE_MODEL' | 'PATIENT' | 'CARE_TEAM';

/** Where a value came from. A closed list, so every source can be named in every language. */
export type DocumentKind =
  | 'DEMOGRAPHICS'
  | 'DIAGNOSIS'
  | 'LAB_RESULT'
  | 'PATHOLOGY_REPORT'
  | 'IMAGING_REPORT'
  | 'CLINICAL_NOTE'
  | 'MEDICATION'
  | 'PROCEDURE'
  | 'ALLERGY'
  | 'REPORT_PHOTO'
  | 'INTAKE'
  | 'MANUAL'
  | 'CARE_TEAM'
  | 'TREATMENT_TIMELINE';

export interface FactSource {
  readonly document: DocumentKind;
  /** The record's own title, as written in it (stays on the device). */
  readonly title?: string;
  /** The record's date. */
  readonly date?: IsoDate;
  /** A verbatim span of the record that supports the value (Evidence Trail, MAT-05). */
  readonly quote?: string;
  /** The FHIR resource or document it came from, e.g. "Observation/her2-ihc". */
  readonly ref?: string;
}

/** A proposed value for one fact, from one source. */
export interface Candidate extends FactInput {
  readonly id: string;
  readonly method: FactMethod;
  readonly source: FactSource;
}

export interface ForgedFact extends Candidate {
  readonly status: FactStatus;
  /** Other values the records hold for this fact (REC-10), most recent first. */
  readonly conflicts?: readonly Candidate[];
  /**
   * After the patient chose between disagreeing records (REC-10): the values they did not pick,
   * kept so the Oncologist Brief can ask the care team which is right.
   */
  readonly disputed?: readonly Candidate[];
  /** When the forge last changed this fact (ISO timestamp). */
  readonly updatedAt: string;
}

export type FactStore = Readonly<Record<string, ForgedFact>>;

const AUTHORITATIVE: ReadonlySet<FactMethod> = new Set(['PATIENT', 'CARE_TEAM']);

const isSetFact = (id: string): boolean => factDef(id)?.kind === 'set';

/** A comparable form of a value, so equal sets in any order compare equal. */
export function valueKey(id: string, value: FactInput['value']): string {
  if (Array.isArray(value)) return JSON.stringify(expandSet(id, value as readonly string[]));
  return JSON.stringify(value);
}

const sameValue = (id: string, a: FactInput, b: FactInput): boolean =>
  valueKey(id, a.value) === valueKey(id, b.value) && (a.qualifier ?? '') === (b.qualifier ?? '');

/** The date that makes a candidate newer than another: when it was observed or recorded. */
export const dateOf = (c: Candidate): string => c.observedAt ?? c.source.date ?? '';

/**
 * REC-10: the value suggested by default when records disagree: the most recent record (for
 * receptor status, the most recent biopsy). A value the patient or care team gave wins a tie.
 */
export function suggestedValue(f: ForgedFact): Candidate {
  return [stripConflicts(f), ...(f.conflicts ?? [])].sort(newestFirst)[0] as Candidate;
}

/** Newest first; a value the patient or care team gave beats a record of the same date. */
function newestFirst(a: Candidate, b: Candidate): number {
  const d = dateOf(b).localeCompare(dateOf(a));
  if (d !== 0) return d;
  return Number(AUTHORITATIVE.has(b.method)) - Number(AUTHORITATIVE.has(a.method));
}

function stripConflicts(f: ForgedFact | Candidate): Candidate {
  const { id, value, method, source } = f;
  const out: Candidate = { id, value, method, source };
  return {
    ...out,
    ...(f.observedAt !== undefined && { observedAt: f.observedAt }),
    ...(f.complete !== undefined && { complete: f.complete }),
    ...(f.qualifier !== undefined && { qualifier: f.qualifier }),
  };
}

/** Set facts from records are unions: each record lists what it knows (a med list, a scan). */
function mergeSet(id: string, cands: readonly Candidate[]): Candidate {
  const sorted = [...cands].sort(newestFirst);
  const members = new Set<string>();
  for (const c of sorted)
    for (const m of Array.isArray(c.value) ? (c.value as readonly string[]) : []) members.add(m);
  const head = sorted[0] as Candidate;
  const domain = factDef(id)?.domain ?? [];
  return {
    ...stripConflicts(head),
    value: domain.filter((m) => members.has(m)),
    // Only a source that says the list is complete can make it complete (absent ⇒ unknown, §9.1).
    complete: sorted.some((c) => c.complete === true),
  };
}

/**
 * Merges new candidates into the store. For each fact the newest candidate wins; candidates
 * that disagree with the winner are kept as conflicts. A CONFIRMED value from the patient or care
 * team is kept as it is, and disagreeing records are attached as conflicts for them to review.
 */
export function forge(store: FactStore, candidates: readonly Candidate[], at: string): FactStore {
  const byId = new Map<string, Candidate[]>();
  for (const c of candidates) {
    if (!FACTS.has(c.id)) continue;
    byId.set(c.id, [...(byId.get(c.id) ?? []), c]);
  }
  const next: Record<string, ForgedFact> = { ...store };
  for (const [id, cands] of byId) {
    const existing = store[id];
    const proposed = isSetFact(id) ? [mergeSet(id, cands)] : [...cands].sort(newestFirst);
    const winner = proposed[0] as Candidate;
    const disagreeing = (base: FactInput, kept: readonly Candidate[] = []) =>
      [...cands, ...kept, ...(existing?.conflicts ?? [])]
        .filter((c) => !sameValue(id, c, base))
        .sort(newestFirst)
        .filter((c, i, all) => all.findIndex((o) => sameValue(id, o, c)) === i)
        .map(stripConflicts);

    if (existing && existing.status === 'CONFIRMED' && AUTHORITATIVE.has(existing.method)) {
      const conflicts = disagreeing(existing);
      next[id] = { ...existing, ...(conflicts.length > 0 && { conflicts }) };
      continue;
    }
    if (existing && existing.status === 'CONFIRMED' && sameValue(id, existing, winner)) {
      next[id] = { ...existing, source: winner.source, updatedAt: at };
      continue;
    }
    // A value the patient confirmed from a record is never dropped silently: when a newer record
    // disagrees, the confirmed value stays as a conflict next to the new one, for them to choose.
    const conflicts = disagreeing(
      winner,
      existing && existing.status === 'CONFIRMED' ? [stripConflicts(existing)] : [],
    );
    next[id] = {
      ...stripConflicts(winner),
      status: 'EXTRACTED',
      updatedAt: at,
      ...(conflicts.length > 0 && { conflicts }),
    };
  }
  return next;
}

/** The patient confirms a fact as it is. */
export function confirmFact(store: FactStore, id: string, at: string): FactStore {
  const f = store[id];
  if (!f || f.status === 'CONFIRMED') return store;
  return { ...store, [id]: { ...f, status: 'CONFIRMED', updatedAt: at } };
}

/** The patient confirms every fact they have reviewed. Facts with open conflicts are skipped. */
export function confirmAll(store: FactStore, at: string): FactStore {
  const next: Record<string, ForgedFact> = { ...store };
  for (const [id, f] of Object.entries(store)) {
    if (f.status === 'CONFIRMED' || (f.conflicts?.length ?? 0) > 0) continue;
    next[id] = { ...f, status: 'CONFIRMED', updatedAt: at };
  }
  return next;
}

/**
 * The patient (or, after their approval, the care team) sets a value. It is CONFIRMED at once and
 * clears any conflicts the patient has now resolved.
 */
export function setFact(
  store: FactStore,
  id: string,
  input: FactInput,
  by: 'PATIENT' | 'CARE_TEAM',
  at: string,
  source?: FactSource,
): FactStore {
  if (!FACTS.has(id)) return store;
  const fact: ForgedFact = {
    id,
    value: input.value,
    method: by,
    status: 'CONFIRMED',
    source: source ?? {
      document: by === 'PATIENT' ? 'MANUAL' : 'CARE_TEAM',
      date: at.slice(0, 10),
    },
    updatedAt: at,
    ...(input.observedAt !== undefined && { observedAt: input.observedAt }),
    ...(input.complete !== undefined && { complete: input.complete }),
    ...(input.qualifier !== undefined && { qualifier: input.qualifier }),
  };
  return { ...store, [id]: fact };
}

/** Picks one of a fact's conflicting values (REC-10): it becomes the confirmed value. */
export function resolveConflict(
  store: FactStore,
  id: string,
  choice: Candidate,
  at: string,
): FactStore {
  const f = store[id];
  if (!f) return store;
  // The patient chose; the values they did not pick stay on record for the care team (REC-10).
  const others = [stripConflicts(f), ...(f.conflicts ?? []), ...(f.disputed ?? [])]
    .filter((c) => !sameValue(id, c, choice))
    .filter((c, i, all) => all.findIndex((o) => sameValue(id, o, c)) === i)
    .sort(newestFirst);
  return {
    ...store,
    [id]: {
      ...stripConflicts(choice),
      status: 'CONFIRMED',
      updatedAt: at,
      ...(others.length > 0 && { disputed: others }),
    },
  };
}

/** The patient says this fact is unknown, or wrong without a replacement. */
export function removeFact(store: FactStore, id: string): FactStore {
  if (!Object.hasOwn(store, id)) return store;
  const next: Record<string, ForgedFact> = { ...store };
  delete next[id];
  return next;
}

/** The engine's input: confirmed facts only, in the stored shape (architecture §17.1). */
export function engineFacts(store: FactStore): Facts {
  const out: Record<string, FactInput> = {};
  for (const [id, f] of Object.entries(store)) {
    if (f.status !== 'CONFIRMED') continue;
    out[id] = {
      value: f.value,
      ...(f.observedAt !== undefined && { observedAt: f.observedAt }),
      ...(f.complete !== undefined && { complete: f.complete }),
      ...(f.qualifier !== undefined && { qualifier: f.qualifier }),
    };
  }
  return out;
}

export interface FactCounts {
  readonly confirmed: number;
  readonly toReview: number;
  readonly conflicts: number;
  readonly total: number;
}

export function countFacts(store: FactStore): FactCounts {
  const all = Object.values(store);
  return {
    confirmed: all.filter((f) => f.status === 'CONFIRMED').length,
    toReview: all.filter((f) => f.status === 'EXTRACTED').length,
    conflicts: all.filter((f) => (f.conflicts?.length ?? 0) > 0).length,
    total: all.length,
  };
}

/** Every fact ID in summary-line order, grouped by the schema's area. */
export function factAreas(): { area: string; ids: string[] }[] {
  const areas = new Map<string, string[]>();
  for (const def of FACTS.values()) areas.set(def.area, [...(areas.get(def.area) ?? []), def.id]);
  return [...areas.entries()].map(([area, ids]) => ({ area, ids }));
}
