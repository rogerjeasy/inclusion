// TrialGPT criterion-level evaluation: Inclusion's pipeline against NIH physician labels
// (ncbi/TrialGPT-Criterion-Annotations; Jin et al., Nature Communications 2024; public domain).
// Method, label mapping and limits: eval/RESULTS.md, "TrialGPT criterion annotations".
//
//   pnpm --filter @inclusion/eval exec tsx scripts/fetch-trialgpt.ts          # once: the data
//   pnpm --filter @inclusion/eval exec tsx scripts/run-trialgpt.ts --arm rules
//   pnpm --filter @inclusion/eval exec tsx scripts/run-trialgpt.ts --arm cloud --dry-run
//   MAX_CALLS=300 pnpm --filter @inclusion/eval exec tsx scripts/run-trialgpt.ts --arm cloud
//   CHROME_PROFILE=<dir> pnpm --filter @inclusion/eval exec tsx scripts/run-trialgpt.ts --arm device
//   CHROME_PROFILE=<dir> MAX_CALLS=300 pnpm --filter @inclusion/eval exec tsx scripts/run-trialgpt.ts --arm hybrid
//
// Arms
//   rules   no model: hard rules (age, sex, pregnancy) through the app's predicate engine, then
//           the app's soft-question settler if the checkout has one; every other criterion open
//   device  + Gemini Nano in Chrome for the rest, through the app's own on-device judge on the
//           dev-only apps/web/demo-pack-runner.html (pnpm dev:web must be running; CHROME_PROFILE
//           is a profile whose on-device model is downloaded; RUNNER_URL overrides the page URL)
//   cloud   + the cloud judge (JUDGE_MODEL, default the app's judge_cloud_model) through Firebase
//           AI Logic with App Check, as scripts/run-eval.ts does
//   hybrid  device first; a batch the device fails (an error, or a reply the validator cannot
//           read) is asked again in the cloud. Run the device arm first: hybrid reuses its replies.
// Options
//   --facts rules|annotator  facts from the deterministic readers only (default), or also from
//                            the cloud model as an offline annotator (ANNOTATOR_MODEL; one call per
//                            patient, cached, counted under MAX_CALLS)
//   --split test|dev|all     default test: the dataset's held-out pairs (training: false)
//   --dry-run                counts the calls a real run would make and estimates their cost;
//                            calls nothing, writes nothing
//   --retry-errors           ask again for cached failures (timeouts)
//   --no-write               print only
//   MAX_CALLS                cost cap on live cloud calls (default 300); the rest stays unmeasured
//   PRICE_IN_PER_M, PRICE_OUT_PER_M  USD per million tokens for the estimate (defaults are
//                            placeholders: set the current price of the model)
//   WEB_ENV_FILE             the web app's .env.local, when running from a checkout without one
// Every model reply is cached in eval/data/trialgpt/replies.jsonl (git-ignored), keyed by backend
// and exact prompt, so a rerun only pays for prompts it has not seen. Writes
// results/<date>-trialgpt-<arm>-<facts>.json and the generated TrialGPT table in RESULTS.md.
// Nothing about a note, a prompt or a reply is printed: only counts and codes.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as prettier from 'prettier';
import { cloudBackend, DEFAULT_CLOUD_MODELS } from '../harness/node/cloud.ts';
import {
  ARMS,
  runTrialGpt,
  verdictTally,
  type Arm,
  type CachedReply,
  type FactsSource,
  type ReplyCache,
  type TrialGptRunResult,
} from '../harness/node/trialgptRun.ts';
import { loadSettler } from '../harness/settle.ts';
import { parseTrialGpt, type Split } from '../harness/trialgpt.ts';
import { renderTrialGptSection, spliceTrialGpt } from '../harness/trialgptReport.ts';
import { openDeviceRunner, type DeviceRunner } from './lib/deviceRunner.ts';

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const value = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const arm = value('--arm') as Arm | undefined;
const facts = (value('--facts') ?? 'rules') as FactsSource;
const split = (value('--split') ?? 'test') as Split | 'all';
if (
  !arm ||
  !ARMS.includes(arm) ||
  !['rules', 'annotator'].includes(facts) ||
  !['test', 'dev', 'all'].includes(split)
) {
  console.error(
    `usage: run-trialgpt.ts --arm <${ARMS.join('|')}> [--facts rules|annotator] [--split test|dev|all] [--dry-run] [--retry-errors] [--no-write]`,
  );
  process.exit(2);
}
const dryRun = flag('--dry-run');
const maxCalls = Number(process.env.MAX_CALLS ?? 300);
const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && v ? Number(v) : d);
const prices = {
  inPerM: num(process.env.PRICE_IN_PER_M, 0.1),
  outPerM: num(process.env.PRICE_OUT_PER_M, 0.4),
};
const cloudModel = process.env.JUDGE_MODEL ?? DEFAULT_CLOUD_MODELS.judge;
const annotatorModel = process.env.ANNOTATOR_MODEL ?? DEFAULT_CLOUD_MODELS.lens;

const here = import.meta.dirname;
const dataDir = join(here, '..', 'data', 'trialgpt');
const dataFile = join(dataDir, 'annotations.jsonl');
const resultsDir = join(here, '..', 'results');
const resultsMd = join(here, '..', 'RESULTS.md');

// ---- the data, exactly the version the lock names ----
if (!existsSync(dataFile)) {
  console.error('no data: run scripts/fetch-trialgpt.ts first');
  process.exit(2);
}
const text = readFileSync(dataFile, 'utf8');
const lock = JSON.parse(
  readFileSync(join(here, '..', 'benchmarks', 'trialgpt-source.json'), 'utf8'),
) as {
  sha256: string;
};
if (createHash('sha256').update(text).digest('hex') !== lock.sha256) {
  console.error('the data file does not match benchmarks/trialgpt-source.json: fetch it again');
  process.exit(2);
}
const data = parseTrialGpt(text);

// ---- the reply cache: one JSON line per reply, appended as replies arrive ----
const cacheFile = join(dataDir, 'replies.jsonl');
const entries = new Map<string, CachedReply>();
if (existsSync(cacheFile))
  for (const line of readFileSync(cacheFile, 'utf8').split('\n')) {
    if (line.trim() === '') continue;
    const { key, ...entry } = JSON.parse(line) as CachedReply & { key: string };
    entries.set(key, entry);
  }
const cache: ReplyCache = {
  get: (key) => entries.get(key),
  put(key, entry) {
    entries.set(key, entry);
    appendFileSync(cacheFile, `${JSON.stringify({ key, ...entry })}\n`);
  },
};

// ---- live backends, opened only when a call is needed ----
const usage = { calls: 0, input: 0, output: 0, thinking: 0 };
const meter = {
  add(u: unknown) {
    const m = (u ?? {}) as {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
    };
    usage.calls++;
    usage.input += m.promptTokenCount ?? 0;
    usage.output += m.candidatesTokenCount ?? 0;
    usage.thinking += m.thoughtsTokenCount ?? 0;
  },
};
const cloudModels = {
  judge: cloudModel,
  lens: annotatorModel,
  compile: DEFAULT_CLOUD_MODELS.compile,
};
let runner: DeviceRunner | undefined;

const result = await runTrialGpt({
  data,
  arm,
  facts,
  split,
  cloudModel,
  annotatorModel,
  cache,
  settler: await loadSettler(),
  maxCalls: Number.isFinite(maxCalls) && maxCalls >= 0 ? maxCalls : 300,
  dryRun,
  retryErrors: flag('--retry-errors'),
  prices,
  now: () => new Date(),
  log: (line) => console.log(line),
  async openDevice() {
    runner = await openDeviceRunner(process.env.CHROME_PROFILE, process.env.RUNNER_URL);
    const r = runner;
    return {
      model: r.model,
      async ask(b) {
        const t0 = performance.now();
        const { reply, source } = await r.judge(b.summary, b.batch);
        return { reply, source, ms: performance.now() - t0 };
      },
    };
  },
  async openCloud() {
    const backend = await cloudBackend(cloudModels, meter);
    return { model: cloudModel, ask: (b) => backend.call(b.task) };
  },
  async openAnnotator() {
    const backend = await cloudBackend(cloudModels, meter);
    return {
      model: annotatorModel,
      ask: (prompt, schema) =>
        backend.call({ kind: 'lens', id: 'trialgpt:annotate', prompt, schema, refs: [] }),
    };
  },
});
await runner?.close();

// ---- report ----
const pct = (x: number | null) => (x === null ? '-' : `${(x * 100).toFixed(1)}%`);
const m = result.metrics;
console.log(
  `${result.arm} arm, facts from ${result.facts}, ${result.split} split: ${m.planned} pairs (${result.dropped} dropped from the file), routes ${JSON.stringify(result.routes)}`,
);
for (const [name, c] of Object.entries(result.calls))
  if (c.hits + c.live + c.wouldCall > 0)
    console.log(
      `${name}: ${c.hits} cached, ${c.live} live, ${c.wouldCall} not made${c.capped ? ` (${c.capped} capped)` : ''}, ${c.errors} errors`,
    );
if (result.arm === 'hybrid')
  console.log(`hybrid: ${result.hybridRetries} batches retried in the cloud`);
if (usage.calls > 0)
  console.log(
    `usage: ${usage.calls} cloud calls · input ${usage.input} tokens · output ${usage.output} · thinking ${usage.thinking}`,
  );
const e = result.estimate;
if (e.cloudCalls > 0 || e.cloudCallsUpperBound > 0)
  console.log(
    `estimate: ${e.cloudCalls} cloud calls still to make${e.cloudCallsUpperBound > e.cloudCalls ? ` (up to ${e.cloudCallsUpperBound} if every device batch without a cached answer fails over)` : ''} · ~${e.inputTokens} input + ~${e.outputTokens} output tokens · ~$${e.usd}${e.usdUpperBound > e.usd ? ` (up to ~$${e.usdUpperBound})` : ''} at $${prices.inPerM}/$${prices.outPerM} per million tokens (in/out)`,
  );
if (m.measured > 0)
  console.log(
    `measured ${m.measured} of ${m.planned}: agreement ${pct(m.agreement)} (${pct(m.agreementCi?.[0] ?? null)}-${pct(m.agreementCi?.[1] ?? null)}), unsafe ${pct(m.unsafe)} (${pct(m.unsafeCi?.[0] ?? null)}-${pct(m.unsafeCi?.[1] ?? null)}), unknown ${pct(m.unknown)}, verdicts ${JSON.stringify(verdictTally(result.items))}`,
  );
console.log(
  `reference (TrialGPT GPT-4 labels on the same pairs): agreement ${pct(result.reference.agreement)}, unsafe ${pct(result.reference.unsafe)}, 4-way labels equal ${pct(result.reference.exact)}`,
);
if (!dryRun && !m.complete)
  console.log(
    'incomplete: some pairs were not measured; RESULTS.md was not updated with this run.',
  );

// ---- write ----
if (!dryRun && !flag('--no-write')) {
  const format = async (t: string, path: string) =>
    prettier.format(t, { ...(await prettier.resolveConfig(path)), filepath: path });
  const date = result.measuredAt.slice(0, 10);
  const name = `${date}-trialgpt-${result.arm}-${result.facts}${result.split === 'test' ? '' : `-${result.split}`}.json`;
  const out = join(resultsDir, name);
  writeFileSync(out, await format(`${JSON.stringify(result, null, 2)}\n`, out));
  console.log(`wrote results/${name}`);
  const runs = readdirSync(resultsDir)
    .filter((f) => /-trialgpt-.+\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(join(resultsDir, f), 'utf8')) as TrialGptRunResult);
  const md = spliceTrialGpt(readFileSync(resultsMd, 'utf8'), renderTrialGptSection(runs));
  writeFileSync(resultsMd, await format(md, resultsMd));
  console.log('updated the TrialGPT table in RESULTS.md');
}
process.exit(0);
