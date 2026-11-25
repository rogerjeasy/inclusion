// Soft-question judging, the pure half (architecture §10.3–10.5, MAT-02/MAT-03).
// planJudging dedupes and batches questions; buildJudgePrompt renders the only prompt a
// JudgeModel receives; validateJudgeReply fails closed on anything it cannot prove.
import type { DeidentifiedSummary } from '../dataClasses';
import { factDef } from './catalog';
import { sortFactIds } from './facts';
import { compareText, indexTrials } from './rank';
import type { CriteriaProgram, ScreeningResults, Verdict, Verdicts } from './types';

export const MAX_BATCH_SIZE = 5;
export const MAX_QUESTION_CHARS = 300;

export interface JudgeQuestion {
  /** `q1`…`q5`, local to the batch: what the model answers by. */
  readonly label: string;
  readonly qhash: string;
  readonly question: string;
  /** The facts the judge may cite, as facts-onc-1 IDs in summary order. */
  readonly facts: readonly string[];
}

export interface JudgeBatch {
  readonly questions: readonly JudgeQuestion[];
}

export interface PlanOptions {
  /** At most 5 (the output budget). Drop to 3 when replies run long (§10.3). */
  readonly batchSize?: number;
}

/**
 * Collects the soft questions of the shortlisted trials that have no cached verdict, dedupes
 * them by qhash (identical questions are judged once), groups questions that need the same
 * facts, and splits them into batches.
 */
export function planJudging(
  results: ScreeningResults,
  trials: readonly CriteriaProgram[],
  verdicts: Verdicts,
  options: PlanOptions = {},
): JudgeBatch[] {
  const size = Math.max(
    1,
    Math.min(MAX_BATCH_SIZE, Math.floor(options.batchSize ?? MAX_BATCH_SIZE)),
  );
  const byId = indexTrials(trials);
  const pending = new Map<string, { question: string; facts: Set<string> }>();
  const shortlisted = [...results.shortlist].sort(compareText);
  for (const nctId of shortlisted) {
    const trial = byId.get(nctId);
    if (!trial) continue;
    for (const q of trial.soft) {
      if (Object.hasOwn(verdicts, q.qhash)) continue;
      if (q.question.length === 0 || q.question.length > MAX_QUESTION_CHARS) continue; // I10
      const entry = pending.get(q.qhash);
      if (entry) q.facts.forEach((f) => entry.facts.add(f));
      else pending.set(q.qhash, { question: q.question, facts: new Set(q.facts) });
    }
  }
  const items = [...pending.entries()].map(([qhash, e]) => {
    const facts = sortFactIds([...e.facts].filter((f) => factDef(f) !== undefined));
    const signature = facts.map((f) => String(factDef(f)?.n ?? 0).padStart(3, '0')).join(',');
    return { qhash, question: e.question, facts, signature };
  });
  items.sort((a, b) => compareText(a.signature, b.signature) || compareText(a.qhash, b.qhash));

  const batches: JudgeBatch[] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push({
      questions: items.slice(i, i + size).map((it, j) => ({
        label: `q${j + 1}`,
        qhash: it.qhash,
        question: it.question,
        facts: it.facts,
      })),
    });
  }
  return batches;
}

/** The judge's structured output (the validator still checks every field, MAT-03). Used by every
 * judge instance, so device, cloud and the demo pack builder share one contract. */
export const JUDGE_RESPONSE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      verdict: { type: 'string', enum: ['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN'] },
      facts: { type: 'array', items: { type: 'string' } },
    },
    required: ['id', 'verdict', 'facts'],
  },
} as const;

/** The judge prompt (§6.5). JudgePrompt can only be built from a summary and public questions. */
export function buildJudgePrompt(summary: DeidentifiedSummary, batch: JudgeBatch): string {
  const labelOf = new Map(summary.lines.map((l) => [l.factId, l.label]));
  const questionLines = batch.questions.map((q) => {
    const cite = q.facts.map((f) => labelOf.get(f)).filter((l): l is string => l !== undefined);
    return `${q.label} ${q.question} [facts: ${cite.join(', ')}]`;
  });
  return [
    "You check one patient's facts against clinical-trial criteria.",
    'Use only the FACTS. If the facts do not answer a question, answer UNKNOWN.',
    'APPLIES means the facts show the statement is true for this patient. DOES_NOT_APPLY means the facts show it is false.',
    'Cite the F numbers you used, only from the facts listed for that question. A fact shown as UNKNOWN cannot be cited.',
    '',
    'FACTS',
    summary.text,
    '',
    'QUESTIONS',
    ...questionLines,
    '',
    'Return only JSON, one object per question: [{"id":"q1","verdict":"APPLIES|DOES_NOT_APPLY|UNKNOWN","facts":["F…"]}]',
  ].join('\n');
}

// ---------- Fail-closed validator (§10.5) ----------

/** What came back from the model call. iOS returns a tool call's arguments (PLT-01). */
export type JudgeReply =
  | { readonly kind: 'TEXT'; readonly text: string }
  | { readonly kind: 'TOOL'; readonly args: unknown }
  | { readonly kind: 'ERROR'; readonly error: 'TIMEOUT' | 'BUSY' | 'QUOTA' | 'SDK' };

export type ValidationReason =
  | 'ACCEPTED'
  | 'MODEL_UNKNOWN'
  | 'MODEL_ERROR'
  | 'MALFORMED'
  | 'SCHEMA_MISMATCH'
  | 'MISSING'
  | 'DUPLICATE'
  | 'INVALID_VERDICT'
  | 'UNCITED'
  | 'CITED_UNAVAILABLE_FACT'
  | 'CITED_FACT_NOT_IN_QUESTION'
  /** The on-device audit (audit.ts) gave a different answer: definitive UNKNOWN. */
  | 'AUDIT_DISAGREED'
  /** The on-device audit could not be read: UNKNOWN, retried by the next screening. */
  | 'AUDIT_FAILED';

export interface ValidatedVerdict {
  readonly label: string;
  readonly qhash: string;
  readonly verdict: Verdict;
  readonly reason: ValidationReason;
  /** Cited fact IDs, for ACCEPTED verdicts. */
  readonly facts: readonly string[];
  /** Whether the verdict may enter verdictCache. Transient failures are retried instead. */
  readonly cacheable: boolean;
}

const VERDICTS: readonly Verdict[] = ['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN'];
const TRANSIENT: ReadonlySet<ValidationReason> = new Set([
  'MODEL_ERROR',
  'MALFORMED',
  'SCHEMA_MISMATCH',
  'MISSING',
]);

/** Strips one surrounding Markdown code fence, which models often add around JSON. */
function unfence(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  return m ? (m[1] ?? '').trim() : t;
}

interface RawItem {
  readonly id: string;
  readonly verdict: string;
  readonly facts: readonly string[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Strict shape check: an array of {id, verdict, facts} with no other fields. */
function parseItems(payload: unknown): RawItem[] | null {
  const list = isPlainObject(payload)
    ? Object.keys(payload).length === 1
      ? payload.verdicts
      : undefined
    : payload;
  if (!Array.isArray(list)) return null;
  const items: RawItem[] = [];
  for (const it of list) {
    if (!isPlainObject(it)) return null;
    const keys = Object.keys(it);
    if (keys.some((k) => k !== 'id' && k !== 'verdict' && k !== 'facts')) return null;
    const { id, verdict, facts } = it;
    if (typeof id !== 'string' || typeof verdict !== 'string') return null;
    if (!Array.isArray(facts) || !facts.every((f) => typeof f === 'string')) return null;
    items.push({ id, verdict, facts });
  }
  return items;
}

/**
 * Validates one model reply against its batch and the summary it was built from. Every rule
 * turns the affected verdict, or the whole batch, into UNKNOWN; nothing is ever upgraded.
 */
export function validateJudgeReply(
  reply: JudgeReply,
  batch: JudgeBatch,
  summary: DeidentifiedSummary,
): ValidatedVerdict[] {
  const all = (reason: ValidationReason): ValidatedVerdict[] =>
    batch.questions.map((q) => ({
      label: q.label,
      qhash: q.qhash,
      verdict: 'UNKNOWN',
      reason,
      facts: [],
      cacheable: !TRANSIENT.has(reason),
    }));

  if (reply.kind === 'ERROR') return all('MODEL_ERROR');
  let payload: unknown;
  if (reply.kind === 'TEXT') {
    try {
      payload = JSON.parse(unfence(reply.text));
    } catch {
      return all('MALFORMED');
    }
  } else {
    payload = reply.args;
  }
  const items = parseItems(payload);
  if (items === null) return all('SCHEMA_MISMATCH');

  const byLabel = new Map<string, RawItem[]>();
  for (const it of items) byLabel.set(it.id, [...(byLabel.get(it.id) ?? []), it]);
  const lines = new Map(summary.lines.map((l) => [l.label, l]));

  return batch.questions.map((q): ValidatedVerdict => {
    const unknown = (reason: ValidationReason): ValidatedVerdict => ({
      label: q.label,
      qhash: q.qhash,
      verdict: 'UNKNOWN',
      reason,
      facts: [],
      cacheable: !TRANSIENT.has(reason),
    });
    const answers = byLabel.get(q.label) ?? [];
    if (answers.length === 0) return unknown('MISSING');
    if (answers.length > 1) return unknown('DUPLICATE');
    const a = answers[0] as RawItem;
    if (!VERDICTS.includes(a.verdict as Verdict)) return unknown('INVALID_VERDICT');
    if (a.verdict === 'UNKNOWN') return unknown('MODEL_UNKNOWN');
    if (a.facts.length === 0) return unknown('UNCITED');
    const cited: string[] = [];
    for (const label of a.facts) {
      const line = lines.get(label);
      if (!line || line.unknown) return unknown('CITED_UNAVAILABLE_FACT');
      if (!q.facts.includes(line.factId)) return unknown('CITED_FACT_NOT_IN_QUESTION');
      cited.push(line.factId);
    }
    return {
      label: q.label,
      qhash: q.qhash,
      verdict: a.verdict as Verdict,
      reason: 'ACCEPTED',
      facts: sortFactIds(cited),
      cacheable: true,
    };
  });
}

/** Merges validated verdicts into the cache; transient failures are left out to be retried. */
export function mergeVerdicts(
  verdicts: Verdicts,
  validated: readonly ValidatedVerdict[],
): Verdicts {
  const next: Record<string, Verdict> = { ...verdicts };
  for (const v of validated) if (v.cacheable) next[v.qhash] = v.verdict;
  return next;
}
