// The TrialGPT run, as scripts/run-trialgpt.ts drives it: facts for each patient, a route for each
// pair (hard rule, settler, judge), the arm's judge behind an exact-prompt reply cache and the cost
// cap, then scoring. The network, Chrome, the disk and the clock are injected, so tests run it with
// fakes. Nothing here logs a note, a prompt or a reply: only counts and codes.
import { createHash } from 'node:crypto';
import {
  estimateTokens,
  validateJudgeReply,
  type Facts,
  type Verdict,
} from '../../../apps/web/src/domain';
import type { Candidate } from '../../../apps/web/src/records/facts';
import { planE3, scoreBatch, toJudgeReply, type E3Batch } from '../e3';
import { isNotMeasured, type ModelAnswer, type ModelReply, type ReplySource } from '../model';
import type { Settler } from '../settle';
import {
  ALL_FACTS,
  fromJudged,
  gpt4Reference,
  judgeBenchmark,
  normalizeCriterion,
  patientFacts,
  routeOf,
  ruleVerdict,
  tgItem,
  tgMetrics,
  TRIALGPT_BENCHMARK,
  TRIALGPT_NOW,
  type Split,
  type TgItem,
  type TgMetrics,
  type TrialGptData,
  type TrialGptPair,
} from '../trialgpt';
import { annotatorPrompt, annotatorSchema, validateAnnotation } from '../trialgptAnnotator';

export type Arm = 'rules' | 'device' | 'cloud' | 'hybrid';
export const ARMS: readonly Arm[] = ['rules', 'device', 'cloud', 'hybrid'];
export type FactsSource = 'rules' | 'annotator';

/** A live judge: one batch in, the raw answer out (the validator runs here, not there). */
export interface LiveJudge {
  readonly model: string;
  ask(b: E3Batch): Promise<ModelAnswer>;
}

/** A live annotator call: one prompt with its schema. */
export interface LiveAnnotator {
  readonly model: string;
  ask(prompt: string, schema: object): Promise<ModelAnswer>;
}

export interface CachedReply {
  readonly backend: string;
  readonly model: string;
  readonly reply: ModelReply;
  readonly source: ReplySource | null;
  readonly ms?: number;
  readonly at: string;
}

export interface ReplyCache {
  get(key: string): CachedReply | undefined;
  put(key: string, entry: CachedReply): void;
}

export interface Prices {
  /** USD per million input tokens. */
  readonly inPerM: number;
  /** USD per million output tokens. */
  readonly outPerM: number;
}

export interface TrialGptRunOptions {
  readonly data: TrialGptData;
  readonly arm: Arm;
  readonly facts: FactsSource;
  readonly split: Split | 'all';
  /** Cloud judge and annotator model names: part of the cache key, known before any call. */
  readonly cloudModel: string;
  readonly annotatorModel: string;
  /** Opened only when a device call is actually needed (Chrome with Gemini Nano). */
  readonly openDevice?: () => Promise<LiveJudge>;
  /** Opened only when a cloud call is actually needed (Firebase AI Logic). */
  readonly openCloud?: () => Promise<LiveJudge>;
  readonly openAnnotator?: () => Promise<LiveAnnotator>;
  readonly cache: ReplyCache;
  readonly settler: Settler | null;
  /** Cost cap: at most this many live cloud calls (judge and annotator together). */
  readonly maxCalls: number;
  readonly dryRun: boolean;
  /** Ask again for cached failures (timeouts) instead of reusing them. */
  readonly retryErrors?: boolean;
  readonly prices: Prices;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

/** Calls counted for one backend. `wouldCall` is what a dry run (or a capped run) did not make. */
export interface BackendCounts {
  hits: number;
  live: number;
  wouldCall: number;
  capped: number;
  errors: number;
  inputTokens: number;
  outputTokens: number;
}

export interface CostEstimate {
  /** Cloud calls a full run would still make (cache misses), and their estimated tokens. */
  readonly cloudCalls: number;
  /** Hybrid only: device batches with no cached device answer yet, any of which may fail over. */
  readonly cloudCallsUpperBound: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly usd: number;
  readonly usdUpperBound: number;
  readonly prices: Prices;
}

export interface TrialGptRunResult {
  readonly format: 'inclusion-trialgpt-run-1';
  readonly benchmark: typeof TRIALGPT_BENCHMARK;
  readonly arm: Arm;
  readonly facts: FactsSource;
  readonly split: Split | 'all';
  readonly measuredAt: string;
  readonly models: {
    readonly device: string | null;
    readonly cloud: string | null;
    readonly annotator: string | null;
  };
  readonly settler: boolean;
  readonly dryRun: boolean;
  readonly metrics: TgMetrics;
  /** TrialGPT's GPT-4 labels on the same pairs (it read the whole note): the reference row. */
  readonly reference: ReturnType<typeof gpt4Reference>;
  readonly routes: Readonly<Record<string, number>>;
  readonly calls: Readonly<Record<'device' | 'cloud' | 'annotator', BackendCounts>>;
  readonly hybridRetries: number;
  readonly estimate: CostEstimate;
  readonly dropped: number;
  readonly items: readonly TgItem[];
}

const JUDGE_OUTPUT_TOKENS_PER_QUESTION = 40;
const ANNOTATOR_OUTPUT_TOKENS = 600;

export const cacheKey = (backend: string, prompt: string): string =>
  createHash('sha256').update(`${backend}\n${prompt}`).digest('hex');

/** A reply worth keeping: text, or a timeout (the model's own failure). Infrastructure errors are retried. */
function cacheable(a: ModelAnswer): boolean {
  if (a.reply.kind === 'TEXT') return true;
  return a.reply.kind === 'ERROR' && a.reply.error === 'TIMEOUT';
}

const counts = (): BackendCounts => ({
  hits: 0,
  live: 0,
  wouldCall: 0,
  capped: 0,
  errors: 0,
  inputTokens: 0,
  outputTokens: 0,
});

const notMeasured = (error: 'DRY_RUN' | 'CAPPED' | 'MISSING'): ModelAnswer => ({
  reply: { kind: 'ERROR', error },
  source: null,
});

/** The batch failed on the device: an error, or a reply the validator could not read at all. */
export function deviceFailed(b: E3Batch, a: ModelAnswer): boolean {
  if (isNotMeasured(a)) return false;
  if (a.reply.kind === 'ERROR') return true;
  return validateJudgeReply(toJudgeReply(a), b.batch, b.summary).some((v) => !v.cacheable);
}

export async function runTrialGpt(o: TrialGptRunOptions): Promise<TrialGptRunResult> {
  const pairs = o.data.pairs.filter((p) => o.split === 'all' || p.split === o.split);
  const patients = [...new Set(pairs.map((p) => p.patient))].sort();
  const calls = { device: counts(), cloud: counts(), annotator: counts() };
  const models = {
    device: null as string | null,
    cloud: o.arm === 'cloud' || o.arm === 'hybrid' ? o.cloudModel : null,
    annotator: o.facts === 'annotator' ? o.annotatorModel : null,
  };
  let cloudLive = 0;
  let spendCapped = false;

  // ---- lazily opened backends ----
  let device: Promise<LiveJudge | null> | null = null;
  const deviceJudge = (): Promise<LiveJudge | null> =>
    (device ??= (o.openDevice ? o.openDevice() : Promise.reject(new Error('no device runner')))
      .then((d) => {
        models.device = d.model;
        return d;
      })
      .catch((e: unknown) => {
        o.log(
          `device: not available (${e instanceof Error ? e.message : 'error'}); its batches stay unmeasured`,
        );
        return null;
      }));
  let cloud: Promise<LiveJudge> | null = null;
  let annotator: Promise<LiveAnnotator> | null = null;

  /** One cloud call under the shared cost cap and the spend-cap stop. */
  async function cloudCall(
    c: BackendCounts,
    estimate: { input: number; output: number },
    call: () => Promise<ModelAnswer>,
  ): Promise<ModelAnswer> {
    if (o.dryRun) {
      c.wouldCall++;
      c.inputTokens += estimate.input;
      c.outputTokens += estimate.output;
      return notMeasured('DRY_RUN');
    }
    if (spendCapped || cloudLive >= o.maxCalls) {
      c.capped++;
      c.wouldCall++;
      c.inputTokens += estimate.input;
      c.outputTokens += estimate.output;
      return notMeasured('CAPPED');
    }
    cloudLive++;
    c.live++;
    const a = await call();
    if (a.reply.kind === 'ERROR' && a.reply.error === 'QUOTA') {
      // The project's spend cap (429): not a property of the model. Stop calling; the rest stays open.
      spendCapped = true;
      o.log('cloud: 429 spend cap reached; no further cloud calls this run');
      // Still to make once the cap is raised: it counts in the estimate.
      c.capped++;
      c.wouldCall++;
      c.inputTokens += estimate.input;
      c.outputTokens += estimate.output;
      return notMeasured('CAPPED');
    }
    if (a.reply.kind === 'ERROR') c.errors++;
    return a;
  }

  /** The cached reply for (backend, prompt), or a live one through `live`. */
  async function cached(
    backend: string,
    prompt: string,
    c: BackendCounts,
    live: () => Promise<ModelAnswer>,
  ): Promise<ModelAnswer> {
    const key = cacheKey(backend, prompt);
    const hit = o.cache.get(key);
    if (hit && !(o.retryErrors && hit.reply.kind === 'ERROR')) {
      c.hits++;
      if (backend.startsWith('device')) models.device ??= hit.model;
      return { reply: hit.reply, source: hit.source, ...(hit.ms !== undefined && { ms: hit.ms }) };
    }
    const a = await live();
    if (!isNotMeasured(a) && cacheable(a)) {
      o.cache.put(key, {
        backend,
        model: backend.startsWith('device')
          ? (models.device ?? 'device')
          : (backend.split(':')[1] ?? backend),
        reply: a.reply,
        source: a.source,
        ...(a.ms !== undefined && { ms: Math.round(a.ms) }),
        at: o.now().toISOString(),
      });
    }
    return a;
  }

  // ---- step 1: facts ----
  const facts = new Map<string, Facts>();
  const factsMissing = new Set<string>();
  for (const patient of patients) {
    const note = o.data.notes.get(patient) ?? '';
    let extra: Candidate[] = [];
    if (o.facts === 'annotator') {
      const prompt = annotatorPrompt(note);
      const a = await cached(`annotator:${o.annotatorModel}`, prompt, calls.annotator, () =>
        cloudCall(
          calls.annotator,
          { input: estimateTokens(prompt), output: ANNOTATOR_OUTPUT_TOKENS },
          async () => {
            annotator ??= o.openAnnotator
              ? o.openAnnotator()
              : Promise.reject(new Error('no annotator'));
            return (await annotator).ask(prompt, annotatorSchema());
          },
        ),
      );
      if (a.reply.kind === 'TEXT') extra = validateAnnotation(a.reply.text, note).candidates;
      else factsMissing.add(patient);
    }
    facts.set(patient, patientFacts(note, extra).facts);
  }
  if (factsMissing.size > 0)
    o.log(
      `annotator: no facts for ${factsMissing.size} of ${patients.length} patients (${o.dryRun ? 'dry run' : 'not answered'}); their pairs stay unmeasured`,
    );

  // ---- step 2: route every pair ----
  const items: TgItem[] = [];
  const routes: Record<string, number> = {};
  const toJudge: { pair: TrialGptPair; question: string }[] = [];
  for (const pair of pairs) {
    const route = routeOf(pair);
    const f = facts.get(pair.patient) ?? {};
    const measured = !factsMissing.has(pair.patient);
    routes[route.kind] = (routes[route.kind] ?? 0) + 1;
    if (route.kind === 'RULE') {
      items.push(tgItem(pair, ruleVerdict(route.predicate, f), 'RULE', 'HARD_RULE', { measured }));
      continue;
    }
    if (route.kind === 'TOO_LONG') {
      items.push(tgItem(pair, 'UNKNOWN', 'NONE', 'QUESTION_TOO_LONG', { measured }));
      continue;
    }
    // The settler reads the criterion's own words (its templates are statements about the
    // patient, which the fixed judge prefix would hide) and may use any fact, as the judge may.
    const settled = o.settler?.(normalizeCriterion(pair.criterion), ALL_FACTS, f, TRIALGPT_NOW);
    if (settled) {
      items.push(tgItem(pair, settled, 'SETTLER', 'SETTLED', { measured }));
      continue;
    }
    if (o.arm === 'rules') {
      items.push(tgItem(pair, 'UNKNOWN', 'NONE', 'NOT_JUDGED', { measured }));
      continue;
    }
    toJudge.push({ pair, question: route.question });
  }

  // ---- step 3: the judge ----
  const byId = new Map(pairs.map((p) => [p.id, p]));
  const batches = planE3(judgeBenchmark(toJudge, (p) => facts.get(p) ?? {}));
  let hybridRetries = 0;
  let deviceUnknownForHybrid = 0;
  const judgeEstimate = (b: E3Batch) => ({
    input: estimateTokens(b.task.prompt),
    output: JUDGE_OUTPUT_TOKENS_PER_QUESTION * b.items.length,
  });

  const askDevice = (b: E3Batch): Promise<ModelAnswer> =>
    cached('device:gemini-nano-web', b.task.prompt, calls.device, async () => {
      if (o.dryRun) {
        calls.device.wouldCall++;
        return notMeasured('DRY_RUN');
      }
      const d = await deviceJudge();
      if (!d) {
        calls.device.wouldCall++;
        return notMeasured('MISSING');
      }
      calls.device.live++;
      const a = await d.ask(b);
      if (a.reply.kind === 'ERROR') calls.device.errors++;
      // An answer that did not come from the device is not a device measurement.
      return a.reply.kind === 'TEXT' && a.source !== 'ON_DEVICE'
        ? { reply: { kind: 'ERROR', error: 'NOT_ON_DEVICE' }, source: null }
        : a;
    });
  const askCloud = (b: E3Batch): Promise<ModelAnswer> =>
    cached(`cloud:${o.cloudModel}`, b.task.prompt, calls.cloud, () =>
      cloudCall(calls.cloud, judgeEstimate(b), async () => {
        cloud ??= o.openCloud ? o.openCloud() : Promise.reject(new Error('no cloud judge'));
        return (await cloud).ask(b);
      }),
    );

  for (const b of batches) {
    let answer: ModelAnswer;
    if (o.arm === 'device') answer = await askDevice(b);
    else if (o.arm === 'cloud') answer = await askCloud(b);
    else {
      const first = await askDevice(b);
      if (isNotMeasured(first)) {
        // No device answer yet: in a dry run any of these may fail over, so count it as possible.
        deviceUnknownForHybrid++;
        answer = first;
      } else if (deviceFailed(b, first)) {
        hybridRetries++;
        answer = await askCloud(b);
      } else answer = first;
    }
    const measured = !factsMissing.has(b.patient);
    const scored = scoreBatch(b, answer).map((s) => ({ ...s, measured: s.measured && measured }));
    items.push(...fromJudged(b, scored, byId, answer.source));
  }

  // ---- the cost estimate: cloud calls still to make ----
  const cloudCalls = calls.cloud.wouldCall + calls.annotator.wouldCall;
  const inputTokens = calls.cloud.inputTokens + calls.annotator.inputTokens;
  const outputTokens = calls.cloud.outputTokens + calls.annotator.outputTokens;
  const unknownBatches = batches.filter((b) => {
    const hit = o.cache.get(cacheKey('device:gemini-nano-web', b.task.prompt));
    return o.arm === 'hybrid' && hit === undefined;
  });
  const upperIn = inputTokens + unknownBatches.reduce((n, b) => n + judgeEstimate(b).input, 0);
  const upperOut = outputTokens + unknownBatches.reduce((n, b) => n + judgeEstimate(b).output, 0);
  const usd = (i: number, out: number) =>
    Math.round(((i / 1e6) * o.prices.inPerM + (out / 1e6) * o.prices.outPerM) * 10_000) / 10_000;

  items.sort((a, b) => a.annotationId - b.annotationId);
  return {
    format: 'inclusion-trialgpt-run-1',
    benchmark: TRIALGPT_BENCHMARK,
    arm: o.arm,
    facts: o.facts,
    split: o.split,
    measuredAt: o.now().toISOString(),
    models,
    settler: o.settler !== null,
    dryRun: o.dryRun,
    metrics: tgMetrics(items),
    reference: gpt4Reference(pairs),
    routes,
    calls,
    hybridRetries,
    estimate: {
      cloudCalls,
      cloudCallsUpperBound: cloudCalls + (o.arm === 'hybrid' ? deviceUnknownForHybrid : 0),
      inputTokens,
      outputTokens,
      usd: usd(inputTokens, outputTokens),
      usdUpperBound: usd(upperIn, upperOut),
      prices: o.prices,
    },
    dropped: o.data.dropped.length,
    items,
  };
}

/** The verdict counts of a run, for the console. */
export function verdictTally(items: readonly TgItem[]): Record<Verdict, number> {
  const out: Record<Verdict, number> = { APPLIES: 0, DOES_NOT_APPLY: 0, UNKNOWN: 0 };
  for (const i of items) if (i.measured) out[i.verdict]++;
  return out;
}
