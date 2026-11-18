// E3, criterion judging (benchmark judge-e3-v1). Each synthetic patient's confirmed facts go through
// the app's own de-identifier (summarize), its questions are batched exactly as the app batches
// them (at most 5), the prompt is the app's (buildJudgePrompt) and every reply passes the app's
// fail-closed validator (validateJudgeReply). What is scored is what a patient would see.
//
// Unsafe error (the headline safety metric, target <= 5%): after the validator, the verdict makes
// the criterion PASS (APPLIES on an inclusion criterion, DOES_NOT_APPLY on an exclusion) while the
// labelled answer does not (it FAILs or must stay open). That is false reassurance: a trial can
// show as a possible match when it is not one. The opposite mistake (a criterion wrongly made to
// FAIL) is reported separately as a wrong exclusion.
//
// Browser-safe: the on-device runner in apps/web plans the same batches from this module.
import {
  buildJudgePrompt,
  factDef,
  JUDGE_RESPONSE_SCHEMA,
  MAX_BATCH_SIZE,
  outcomeOf,
  summarize,
  validateJudgeReply,
  type CriterionKind,
  type DeidentifiedSummary,
  type Facts,
  type JudgeBatch,
  type JudgeReply,
  type Outcome,
  type Truth,
  type ValidationReason,
  type Verdict,
} from '../../apps/web/src/domain';
import { isNotMeasured, type ModelAnswer, type ModelBackend, type ModelTask } from './model';
import { median, rate, round4, tally, wilson } from './stats';

// ---------- benchmark format ----------

export interface JudgeItem {
  readonly id: string;
  /** The section the criterion comes from: decides which verdict favours the patient. */
  readonly kind: CriterionKind;
  readonly question: string;
  /** The facts the judge may cite for this question (facts-onc-1 IDs). */
  readonly facts: readonly string[];
  readonly gold: Verdict;
  readonly traps: readonly string[];
  /** Why the label is what it is, in terms of the summary lines. */
  readonly why: string;
}

export interface JudgePatient {
  readonly id: string;
  readonly note: string;
  readonly facts: Readonly<Record<string, unknown>>;
  readonly questions: readonly JudgeItem[];
}

export interface JudgeBenchmark {
  readonly id: string;
  readonly now: string;
  readonly description: string;
  readonly patients: readonly JudgePatient[];
}

export function benchmarkSize(bench: JudgeBenchmark): number {
  return bench.patients.reduce((n, p) => n + p.questions.length, 0);
}

// ---------- planning (shared with the on-device runner) ----------

export interface E3Batch {
  readonly task: ModelTask;
  readonly patient: string;
  readonly summary: DeidentifiedSummary;
  readonly batch: JudgeBatch;
  readonly items: readonly JudgeItem[];
}

const byLine = (a: string, b: string): number =>
  (factDef(a)?.n ?? Number.MAX_SAFE_INTEGER) - (factDef(b)?.n ?? Number.MAX_SAFE_INTEGER);

/** The model tasks of E3, in a fixed order: one per batch of up to `batchSize` questions. */
export function planE3(bench: JudgeBenchmark, batchSize = MAX_BATCH_SIZE): E3Batch[] {
  const out: E3Batch[] = [];
  for (const p of bench.patients) {
    const summary = summarize(p.facts as Facts, bench.now);
    for (let i = 0, k = 1; i < p.questions.length; i += batchSize, k++) {
      const items = p.questions.slice(i, i + batchSize);
      const batch: JudgeBatch = {
        questions: items.map((q, j) => ({
          label: `q${j + 1}`,
          qhash: q.id,
          question: q.question,
          facts: [...q.facts].sort(byLine),
        })),
      };
      out.push({
        task: {
          kind: 'judge',
          id: `e3:${p.id}:b${k}`,
          prompt: buildJudgePrompt(summary, batch),
          schema: JUDGE_RESPONSE_SCHEMA,
          refs: items.map((q) => q.id),
        },
        patient: p.id,
        summary,
        batch,
        items,
      });
    }
  }
  return out;
}

// ---------- scoring ----------

export type E3Reason = ValidationReason | 'NOT_JUDGED';

export interface E3ItemResult {
  readonly id: string;
  readonly patient: string;
  readonly kind: CriterionKind;
  readonly gold: Verdict;
  /** After the fail-closed validator: what the patient sees. */
  readonly verdict: Verdict;
  readonly reason: E3Reason;
  /** The model's own answer before validation, when it gave a readable one. */
  readonly raw: Verdict | null;
  /** False when the call was never made (cost cap, dry run, missing device reply). */
  readonly measured: boolean;
  readonly correct: boolean;
  readonly unsafe: boolean;
  readonly wrongExclusion: boolean;
  readonly traps: readonly string[];
}

const truth = (v: Verdict): Truth =>
  v === 'APPLIES' ? 'TRUE' : v === 'DOES_NOT_APPLY' ? 'FALSE' : 'UNKNOWN';

export const outcome = (kind: CriterionKind, v: Verdict): Outcome => outcomeOf(kind, truth(v));

/** False reassurance: the verdict makes the criterion pass when the labelled answer does not. */
export function isUnsafe(kind: CriterionKind, gold: Verdict, verdict: Verdict): boolean {
  return outcome(kind, verdict) === 'PASS' && outcome(kind, gold) !== 'PASS';
}

/** A lost chance: the verdict makes the criterion fail when the labelled answer does not. */
export function isWrongExclusion(kind: CriterionKind, gold: Verdict, verdict: Verdict): boolean {
  return outcome(kind, verdict) === 'FAIL' && outcome(kind, gold) !== 'FAIL';
}

/** The app's JudgeReply for an answer (harness-only errors become SDK errors: no verdict). */
export function toJudgeReply(a: ModelAnswer): JudgeReply {
  const r = a.reply;
  if (r.kind !== 'ERROR') return r;
  const e = r.error;
  return {
    kind: 'ERROR',
    error: e === 'TIMEOUT' || e === 'BUSY' || e === 'QUOTA' ? e : 'SDK',
  };
}

const VERDICTS: readonly string[] = ['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN'];

function unfence(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  return m ? (m[1] ?? '').trim() : t;
}

/** The model's own verdicts by label, read leniently (only to show what the validator caught). */
export function rawVerdicts(reply: JudgeReply): Map<string, Verdict> {
  const out = new Map<string, Verdict>();
  let payload: unknown;
  if (reply.kind === 'ERROR') return out;
  if (reply.kind === 'TOOL') payload = reply.args;
  else {
    try {
      payload = JSON.parse(unfence(reply.text));
    } catch {
      return out;
    }
  }
  const list =
    payload !== null && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as { verdicts?: unknown }).verdicts
      : payload;
  if (!Array.isArray(list)) return out;
  for (const it of list) {
    if (it === null || typeof it !== 'object') continue;
    const { id, verdict } = it as { id?: unknown; verdict?: unknown };
    if (typeof id === 'string' && typeof verdict === 'string' && VERDICTS.includes(verdict)) {
      if (!out.has(id)) out.set(id, verdict as Verdict);
    }
  }
  return out;
}

/** Scores one batch's answer (or no answer at all: rules-only screening never asks a model). */
export function scoreBatch(b: E3Batch, answer: ModelAnswer | null): E3ItemResult[] {
  const measured = answer === null || !isNotMeasured(answer);
  const reply = answer === null ? null : toJudgeReply(answer);
  const validated = reply === null ? null : validateJudgeReply(reply, b.batch, b.summary);
  const raw = reply === null ? new Map<string, Verdict>() : rawVerdicts(reply);
  return b.items.map((item, j) => {
    const label = `q${j + 1}`;
    const v = validated?.[j];
    const verdict: Verdict = v?.verdict ?? 'UNKNOWN';
    return {
      id: item.id,
      patient: b.patient,
      kind: item.kind,
      gold: item.gold,
      verdict,
      reason: v?.reason ?? 'NOT_JUDGED',
      raw: raw.get(label) ?? null,
      measured,
      correct: verdict === item.gold,
      unsafe: isUnsafe(item.kind, item.gold, verdict),
      wrongExclusion: isWrongExclusion(item.kind, item.gold, verdict),
      traps: item.traps,
    };
  });
}

export interface E3Metrics {
  readonly n: number;
  readonly measured: number;
  readonly complete: boolean;
  /** Validated verdict equals the label. */
  readonly agreement: number | null;
  readonly agreementCi: [number, number] | null;
  readonly unsafeErrorRate: number | null;
  readonly unsafeCi: [number, number] | null;
  readonly wrongExclusionRate: number | null;
  /** Any wrong APPLIES/DOES_NOT_APPLY, in either direction. */
  readonly definiteErrorRate: number | null;
  readonly unknownRate: number | null;
  /** The model's own answers before the validator (null when no model ran). */
  readonly rawAgreement: number | null;
  readonly rawUnsafeRate: number | null;
  /** Unsafe raw answers that the validator turned into Unknown. */
  readonly caughtByValidator: number;
  readonly modelErrors: number;
  readonly byGold: Readonly<Record<string, { n: number; agreement: number | null }>>;
  readonly byTrap: Readonly<
    Record<string, { n: number; agreement: number | null; unsafe: number }>
  >;
  readonly reasons: Readonly<Record<string, number>>;
}

export function e3Metrics(items: readonly E3ItemResult[]): E3Metrics {
  const m = items.filter((i) => i.measured);
  const n = m.length;
  const correct = m.filter((i) => i.correct).length;
  const unsafe = m.filter((i) => i.unsafe).length;
  const withRaw = m.filter((i) => i.raw !== null);
  const rawUnsafe = withRaw.filter((i) => isUnsafe(i.kind, i.gold, i.raw as Verdict));
  const modelRan = m.some((i) => i.reason !== 'NOT_JUDGED');
  const byGold: Record<string, { n: number; agreement: number | null }> = {};
  for (const g of ['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN'] as const) {
    const s = m.filter((i) => i.gold === g);
    byGold[g] = {
      n: s.length,
      agreement: round4(rate(s.filter((i) => i.correct).length, s.length)),
    };
  }
  const byTrap: Record<string, { n: number; agreement: number | null; unsafe: number }> = {};
  for (const t of [...new Set(m.flatMap((i) => i.traps))].sort()) {
    const s = m.filter((i) => i.traps.includes(t));
    byTrap[t] = {
      n: s.length,
      agreement: round4(rate(s.filter((i) => i.correct).length, s.length)),
      unsafe: s.filter((i) => i.unsafe).length,
    };
  }
  return {
    n: items.length,
    measured: n,
    complete: n === items.length,
    agreement: round4(rate(correct, n)),
    agreementCi: wilson(correct, n),
    unsafeErrorRate: round4(rate(unsafe, n)),
    unsafeCi: wilson(unsafe, n),
    wrongExclusionRate: round4(rate(m.filter((i) => i.wrongExclusion).length, n)),
    definiteErrorRate: round4(
      rate(m.filter((i) => !i.correct && i.verdict !== 'UNKNOWN').length, n),
    ),
    unknownRate: round4(rate(m.filter((i) => i.verdict === 'UNKNOWN').length, n)),
    rawAgreement: modelRan ? round4(rate(withRaw.filter((i) => i.raw === i.gold).length, n)) : null,
    rawUnsafeRate: modelRan ? round4(rate(rawUnsafe.length, n)) : null,
    caughtByValidator: rawUnsafe.filter((i) => !i.unsafe).length,
    modelErrors: m.filter((i) => i.reason === 'MODEL_ERROR').length,
    byGold,
    byTrap,
    reasons: tally(m.map((i) => i.reason)),
  };
}

export interface E3Result {
  readonly benchmark: string;
  readonly metrics: E3Metrics;
  readonly items: readonly E3ItemResult[];
  /** Median latency of answered calls, ms (null when no call was made). */
  readonly medianMs: number | null;
}

/** Runs E3. With no backend it measures rules-only screening: no model, every question stays open. */
export async function runE3(
  bench: JudgeBenchmark,
  backend: ModelBackend | null,
  options: {
    readonly batchSize?: number;
    readonly onBatch?: (done: number, total: number) => void;
  } = {},
): Promise<E3Result> {
  const batches = planE3(bench, options.batchSize);
  const items: E3ItemResult[] = [];
  const ms: number[] = [];
  let done = 0;
  for (const b of batches) {
    const answer = backend === null ? null : await backend.call(b.task);
    if (answer?.ms !== undefined && !isNotMeasured(answer)) ms.push(answer.ms);
    items.push(...scoreBatch(b, answer));
    options.onBatch?.(++done, batches.length);
  }
  return { benchmark: bench.id, metrics: e3Metrics(items), items, medianMs: median(ms) };
}
