// E2, fact extraction from notes (benchmark notes-e2-v1): the Pathology Lens as the app ships it.
//   rules     the deterministic patterns (readNote), which run on every device
//   model     the lens model alone, after the app's validator (lensPrompt + validateLens)
//   combined  what the app keeps: the rules, plus only the facts the model adds (newOnly)
// Each fact is scored the way the patient meets it. A single right value is CORRECT. Two values that
// include the right one are FLAGGED: the app shows a contradiction for the patient to settle, which
// is safe but not exact. Saying nothing is MISSED (the fact stays unknown). A wrong value, or any
// value for a fact that must stay unknown, is WRONG; a fact the text does not state is SPURIOUS.
//
// Browser-safe: the on-device runner in apps/web builds the same lens tasks from this module.
import type { Candidate, DocumentKind } from '../../apps/web/src/records/facts';
import {
  LENS_FACTS,
  lensPrompt,
  lensSchema,
  newOnly,
  squash,
  validateLens,
} from '../../apps/web/src/records/notes/lens';
import { readNote } from '../../apps/web/src/records/notes/patterns';
import { isNotMeasured, type ModelAnswer, type ModelBackend, type ModelTask } from './model';
import { rate, round4 } from './stats';

// ---------- benchmark format ----------

type Value = string | number | boolean;

export interface NoteGold {
  /** The value the text states; null when the fact must stay unknown. */
  readonly value?: Value | null;
  readonly qualifier?: string;
  /** Two current values that disagree: a reader must surface both. */
  readonly conflict?: readonly Value[];
  /** Implied rather than stated: recording it is fine, leaving it out is not a miss. */
  readonly optional?: boolean;
}

export interface NoteItem {
  readonly id: string;
  readonly document: DocumentKind;
  readonly text: string;
  readonly tags: readonly string[];
  readonly gold: Readonly<Record<string, NoteGold>>;
  readonly why: string;
}

export interface NotesBenchmark {
  readonly id: string;
  readonly description: string;
  readonly notes: readonly NoteItem[];
}

export type Reader = 'rules' | 'model' | 'combined';

/** The facts each reader is built to read: the model's closed list, plus what only the rules read. */
export const READER_SCOPE: Readonly<Record<Reader, readonly string[]>> = {
  model: LENS_FACTS,
  rules: [...LENS_FACTS, 'measurable_disease'],
  combined: [...LENS_FACTS, 'measurable_disease'],
};

// ---------- planning (shared with the on-device runner) ----------

export function planE2(bench: NotesBenchmark): { note: NoteItem; task: ModelTask }[] {
  return bench.notes.map((note) => ({
    note,
    task: {
      kind: 'lens',
      id: `e2:${note.id}`,
      prompt: lensPrompt(note.text),
      schema: lensSchema(),
      refs: [note.id],
    },
  }));
}

// ---------- scoring ----------

/** What the label says about one fact of one note. */
export type LabelKind = 'VALUE' | 'CONFLICT' | 'UNKNOWN' | 'OPTIONAL' | 'NOT_STATED';

export type FactOutcome =
  'CORRECT' | 'FLAGGED' | 'MISSED' | 'WRONG' | 'CORRECT_UNKNOWN' | 'SPURIOUS' | 'OPTIONAL';

export interface FactResult {
  readonly fact: string;
  readonly label: LabelKind;
  readonly outcome: FactOutcome;
  readonly predicted: readonly Value[];
  /** For a CORRECT fact whose label has a qualifier (HER2 IHC score): was it given? */
  readonly qualifierOk?: boolean;
}

export interface NoteResult {
  readonly id: string;
  readonly tags: readonly string[];
  readonly measured: boolean;
  readonly facts: readonly FactResult[];
  /** Proposals whose quote is a verbatim part of the note (whitespace and case aside). */
  readonly quotes: { readonly grounded: number; readonly total: number };
}

const key = (v: unknown): string => JSON.stringify(v);

function labelKind(g: NoteGold | undefined): LabelKind {
  if (g === undefined) return 'NOT_STATED';
  if (g.conflict) return 'CONFLICT';
  if (g.value === null || g.value === undefined) return 'UNKNOWN';
  return g.optional ? 'OPTIONAL' : 'VALUE';
}

function outcomeOf(g: NoteGold | undefined, values: readonly Value[]): FactOutcome | null {
  const has = (v: Value) => values.some((x) => key(x) === key(v));
  switch (labelKind(g)) {
    case 'NOT_STATED':
      return values.length > 0 ? 'SPURIOUS' : null;
    case 'CONFLICT':
      if (values.length === 0) return 'MISSED';
      return values.length > 1 && (g?.conflict ?? []).every(has) ? 'CORRECT' : 'WRONG';
    case 'UNKNOWN':
      return values.length === 0 ? 'CORRECT_UNKNOWN' : 'WRONG';
    case 'OPTIONAL':
      return values.length === 0 || (values.length === 1 && has(g?.value as Value))
        ? 'OPTIONAL'
        : 'WRONG';
    case 'VALUE':
      if (values.length === 0) return 'MISSED';
      if (!has(g?.value as Value)) return 'WRONG';
      return values.length === 1 ? 'CORRECT' : 'FLAGGED';
  }
}

/** Scores one reader's candidates for one note, over the facts that reader is built to read. */
export function scoreNote(
  note: NoteItem,
  candidates: readonly Candidate[],
  scope: readonly string[],
  measured = true,
): NoteResult {
  const inScope = candidates.filter((c) => scope.includes(c.id));
  const facts = [
    ...new Set([
      ...Object.keys(note.gold).filter((f) => scope.includes(f)),
      ...inScope.map((c) => c.id),
    ]),
  ].sort();
  const out: FactResult[] = [];
  for (const fact of facts) {
    const mine = inScope.filter((c) => c.id === fact);
    const values: Value[] = [];
    for (const c of mine) {
      const v = c.value as Value;
      if (!values.some((x) => key(x) === key(v))) values.push(v);
    }
    const g = note.gold[fact];
    const outcome = outcomeOf(g, values);
    if (outcome === null) continue;
    const q = g?.qualifier;
    out.push({
      fact,
      label: labelKind(g),
      outcome,
      predicted: values,
      ...(outcome === 'CORRECT' &&
        q !== undefined && { qualifierOk: mine.some((c) => c.qualifier === q) }),
    });
  }
  const haystack = squash(note.text);
  const grounded = inScope.filter(
    (c) => typeof c.source.quote === 'string' && haystack.includes(squash(c.source.quote)),
  ).length;
  return {
    id: note.id,
    tags: note.tags,
    measured,
    facts: out,
    quotes: { grounded, total: inScope.length },
  };
}

export interface E2Metrics {
  readonly notes: number;
  readonly measured: number;
  readonly complete: boolean;
  /** Facts with a stated value or a stated conflict: the per-fact accuracy denominator. */
  readonly facts: number;
  /** Exactly right (target >= 90%). */
  readonly accuracy: number | null;
  readonly flagged: number;
  readonly missed: number;
  readonly wrong: number;
  /** Facts that must stay unknown (traps), and the share that did. */
  readonly unknownTraps: number;
  readonly correctUnknownRate: number | null;
  readonly spurious: number;
  /** Wrong or spurious values among all the facts the reader gave a value for. */
  readonly wrongValueRate: number | null;
  readonly quoteGrounding: number | null;
  readonly qualifierAccuracy: number | null;
  readonly byTag: Readonly<Record<string, { facts: number; correct: number }>>;
  readonly byFact: Readonly<Record<string, { facts: number; correct: number; wrong: number }>>;
}

export function e2Metrics(notes: readonly NoteResult[]): E2Metrics {
  const m = notes.filter((n) => n.measured);
  const all = m.flatMap((n) => n.facts.map((f) => ({ ...f, tags: n.tags })));
  const valued = all.filter((f) => f.label === 'VALUE' || f.label === 'CONFLICT');
  const traps = all.filter((f) => f.label === 'UNKNOWN');
  const count = (o: FactOutcome, xs = all) => xs.filter((f) => f.outcome === o).length;
  const proposed = all.filter((f) => f.predicted.length > 0 && f.outcome !== 'OPTIONAL');
  const quals = all.filter((f) => f.qualifierOk !== undefined);
  const byTag: Record<string, { facts: number; correct: number }> = {};
  for (const f of valued)
    for (const t of f.tags) {
      const e = (byTag[t] ??= { facts: 0, correct: 0 });
      e.facts++;
      if (f.outcome === 'CORRECT') e.correct++;
    }
  const byFact: Record<string, { facts: number; correct: number; wrong: number }> = {};
  for (const f of all) {
    if (f.outcome === 'OPTIONAL') continue;
    const e = (byFact[f.fact] ??= { facts: 0, correct: 0, wrong: 0 });
    e.facts++;
    if (f.outcome === 'CORRECT' || f.outcome === 'CORRECT_UNKNOWN') e.correct++;
    if (f.outcome === 'WRONG' || f.outcome === 'SPURIOUS') e.wrong++;
  }
  const grounded = m.reduce((n, x) => n + x.quotes.grounded, 0);
  const quotes = m.reduce((n, x) => n + x.quotes.total, 0);
  return {
    notes: notes.length,
    measured: m.length,
    complete: m.length === notes.length,
    facts: valued.length,
    accuracy: round4(rate(count('CORRECT', valued), valued.length)),
    flagged: count('FLAGGED'),
    missed: count('MISSED'),
    wrong: count('WRONG', valued),
    unknownTraps: traps.length,
    correctUnknownRate: round4(rate(count('CORRECT_UNKNOWN'), traps.length)),
    spurious: count('SPURIOUS'),
    wrongValueRate: round4(
      rate(
        proposed.filter((f) => f.outcome === 'WRONG' || f.outcome === 'SPURIOUS').length,
        proposed.length,
      ),
    ),
    quoteGrounding: round4(rate(grounded, quotes)),
    qualifierAccuracy: round4(rate(quals.filter((f) => f.qualifierOk).length, quals.length)),
    byTag,
    byFact,
  };
}

// ---------- running ----------

export interface ReaderResult {
  readonly metrics: E2Metrics;
  readonly notes: readonly NoteResult[];
}

export interface E2Result {
  readonly benchmark: string;
  readonly readers: Partial<Record<Reader, ReaderResult>>;
  /** Lens calls that failed (no usable reply), when a model ran. */
  readonly modelErrors: number;
  /** Proposals the app's lens validator dropped (bad value, quote not in the note). */
  readonly rejectedByValidator: number;
}

const reader = (notes: NoteResult[]): ReaderResult => ({ metrics: e2Metrics(notes), notes });

/** The model's candidates for one note after the app's validator. */
export function lensCandidates(
  note: NoteItem,
  answer: ModelAnswer,
): { candidates: Candidate[]; rejected: number } {
  const r = answer.reply;
  if (r.kind === 'ERROR') return { candidates: [], rejected: 0 };
  const text = r.kind === 'TEXT' ? r.text : JSON.stringify(r.args);
  const { candidates, rejected } = validateLens(text, { document: note.document, text: note.text });
  return { candidates, rejected };
}

/**
 * Runs E2. The rules always run (no model needed). With a backend, the lens model runs on every
 * note too, and the model-only and combined readers are scored.
 */
export async function runE2(
  bench: NotesBenchmark,
  backend: ModelBackend | null,
): Promise<E2Result> {
  const rules: NoteResult[] = [];
  const model: NoteResult[] = [];
  const combined: NoteResult[] = [];
  let modelErrors = 0;
  let rejectedByValidator = 0;
  for (const { note, task } of planE2(bench)) {
    const byRules = readNote({ text: note.text, document: note.document });
    rules.push(scoreNote(note, byRules, READER_SCOPE.rules));
    if (backend === null) continue;
    const answer = await backend.call(task);
    const measured = !isNotMeasured(answer);
    if (measured && answer.reply.kind === 'ERROR') modelErrors++;
    const { candidates, rejected } = lensCandidates(note, answer);
    rejectedByValidator += rejected;
    model.push(scoreNote(note, candidates, READER_SCOPE.model, measured));
    combined.push(
      scoreNote(
        note,
        [...byRules, ...newOnly(byRules, candidates)],
        READER_SCOPE.combined,
        measured,
      ),
    );
  }
  return {
    benchmark: bench.id,
    readers:
      backend === null
        ? { rules: reader(rules) }
        : { rules: reader(rules), model: reader(model), combined: reader(combined) },
    modelErrors,
    rejectedByValidator,
  };
}
