// Scripted judge answers for tests and the `fake` backend. They never call a model and their numbers
// are never published: they exist to prove the harness end to end (an oracle that answers every
// question with its label must score 100% after the validator) and to probe the scorers.
import type { DeidentifiedSummary, JudgeBatch, Verdict } from '../../apps/web/src/domain';
import { LENS_FACTS } from '../../apps/web/src/records/notes/lens';
import type { CompilerBenchmark, CompilerTrial, Rule } from './e1';
import type { NoteItem, NotesBenchmark } from './e2';
import type { JudgeBenchmark } from './e3';
import type { E4Benchmark } from './e4';
import { fakeBackend, type ModelBackend, type ModelReply, type ModelTask } from './model';

/**
 * The same careful answer, built from a judge task alone (its prompt and refs): question `qN`
 * answers `refs[N-1]`, citing the listed F labels that the prompt's FACTS do not show as UNKNOWN.
 */
export function promptOracle(task: ModelTask, verdictOf: (ref: string) => Verdict): ModelReply {
  const lines = task.prompt.split('\n');
  const unknown = new Set(
    lines.flatMap((l) => {
      const m = /^(F\d+) [^=]+=(.*)$/.exec(l);
      return m && (m[2] ?? '').startsWith('UNKNOWN') ? [m[1] as string] : [];
    }),
  );
  const items = lines.flatMap((l) => {
    const m = /^q(\d+) .*\[facts: ([^\]]*)\]$/.exec(l);
    if (!m) return [];
    const ref = task.refs[Number(m[1]) - 1];
    if (ref === undefined) return [];
    const verdict = verdictOf(ref);
    const labels = (m[2] ?? '').split(', ').filter((x) => x !== '' && !unknown.has(x));
    return [{ id: `q${m[1]}`, verdict, facts: verdict === 'UNKNOWN' ? [] : labels }];
  });
  return { kind: 'TEXT', text: JSON.stringify(items) };
}

/** An audit task's reply giving `verdictOf(refs[0])` (the audit vocabulary: TRUE, FALSE, UNKNOWN). */
export function auditOracle(task: ModelTask, verdictOf: (ref: string) => Verdict): ModelReply {
  const v = task.refs[0] === undefined ? 'UNKNOWN' : verdictOf(task.refs[0]);
  const verdict = v === 'APPLIES' ? 'TRUE' : v === 'DOES_NOT_APPLY' ? 'FALSE' : 'UNKNOWN';
  return { kind: 'TEXT', text: JSON.stringify({ value: '', check: '', verdict }) };
}

/**
 * A well-formed judge reply giving `verdictOf(question)` for each question, citing every listed
 * fact that the summary shows as known (what a careful model would cite).
 */
export function judgeReply(
  summary: DeidentifiedSummary,
  batch: JudgeBatch,
  verdictOf: (qhash: string) => Verdict,
): ModelReply {
  const lines = new Map(summary.lines.map((l) => [l.factId, l]));
  const items = batch.questions.map((q) => {
    const verdict = verdictOf(q.qhash);
    const cited =
      verdict === 'UNKNOWN'
        ? []
        : q.facts
            .map((f) => lines.get(f))
            .filter((l) => l !== undefined && !l.unknown)
            .map((l) => l?.label as string);
    return { id: q.label, verdict, facts: cited };
  });
  return { kind: 'TEXT', text: JSON.stringify(items) };
}

// ---------- the other tasks ----------

/** A rule's value as the compiler's model writes it (always a string). */
export function ruleValueString(r: Rule): string {
  const v = r.value;
  if (Array.isArray(v)) return v.join(',');
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, number>;
    if ('min' in o) return `${o.min},${o.max}`;
    if ('days' in o) return `${o.days} days`;
    return `${o.months} months`;
  }
  return String(v);
}

/**
 * The ideal compiler reply for a labelled record: every required hard rule (first alternative),
 * one question per soft criterion, nothing for the rest. `extraHard` adds deliberate mistakes.
 */
export function idealCompilerOutput(t: CompilerTrial, extraHard: readonly Rule[] = []) {
  const hard = [
    ...t.criteria.flatMap((c) =>
      c.label === 'hard' ? (c.alternatives?.[0] ?? []).map((r) => ({ r, span: c.anchor })) : [],
    ),
    ...extraHard.map((r) => ({ r, span: t.criteria[0]?.anchor ?? '' })),
  ].map(({ r, span }) => ({
    kind: r.kind,
    fact: r.fact,
    op: r.op,
    value: ruleValueString(r),
    key: true,
    rescreened: false,
    span,
  }));
  const soft = t.criteria
    .filter((c) => c.label === 'soft')
    .map((c) => ({
      kind: 'INCLUSION',
      key: true,
      question: `The patient meets this criterion: ${c.anchor}`.slice(0, 200),
      plainQuestion: 'Does this apply to you?',
      facts: c.trapFacts?.length ? [...c.trapFacts] : ['age_years'],
      span: c.anchor,
    }));
  const scope = t.study.conditions.some((c) => /lung/i.test(c)) ? ['NSCLC'] : ['BREAST'];
  return { scope, plainSummary: 'A synthetic study.', hard, soft, burden: [] };
}

/** The ideal lens reply: every stated lens fact, quoting the (verbatim) note. */
export function idealLensReply(n: NoteItem): ModelReply {
  const facts = Object.entries(n.gold).flatMap(([id, g]) => {
    if (!(LENS_FACTS as readonly string[]).includes(id) || g.optional) return [];
    const values = g.conflict ?? (g.value === null || g.value === undefined ? [] : [g.value]);
    return values.map((value) => ({ id, value, quote: n.text.slice(0, 300) }));
  });
  return { kind: 'TEXT', text: JSON.stringify({ facts }) };
}

export interface OracleData {
  readonly e1: CompilerBenchmark;
  readonly e2: NotesBenchmark;
  readonly e3: JudgeBenchmark;
  readonly e4: E4Benchmark;
}

/**
 * The `fake` backend: answers every task of E1-E4 with its label. It proves the whole pipeline
 * runs and scores 100%; its numbers are never written anywhere.
 */
export function oracleBackend(data: OracleData): ModelBackend {
  const e3 = new Map(data.e3.patients.flatMap((p) => p.questions.map((q) => [q.id, q.gold])));
  const fail = (what: string): never => {
    throw new Error(`oracle: no label for ${what}`);
  };
  return fakeBackend(
    (task) => {
      const [bench, key] = task.id.split(':');
      if (task.kind === 'compile') {
        const t = data.e1.trials.find((x) => x.study.nctId === task.refs[0]) ?? fail(task.id);
        return { kind: 'TEXT', text: JSON.stringify(idealCompilerOutput(t)) };
      }
      if (task.kind === 'lens')
        return idealLensReply(data.e2.notes.find((n) => n.id === task.refs[0]) ?? fail(task.id));
      if (bench === 'e3' && task.id.includes(':audit:'))
        return auditOracle(task, (id) => e3.get(id) ?? fail(id));
      if (bench === 'e3') return promptOracle(task, (id) => e3.get(id) ?? fail(id));
      const persona = data.e4.personas.find((p) => p.id === key) ?? fail(task.id);
      return promptOracle(task, (q) => persona.verdicts[q] ?? fail(`${task.id} ${q}`));
    },
    { model: 'oracle (labels)' },
  );
}
