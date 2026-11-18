// Evaluation harness entry point (OPS-08): runs E1-E4 against one backend and publishes the result.
// The judge is a pure function (summary, questions) -> verdicts, so the same benchmark runs against
// every backend. Synthetic data only. Unsafe errors are counted after the fail-closed validator.
//
//   pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend rules-only
//   pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend cloud --dry-run
//   MAX_CALLS=200 pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend cloud [--only e3,e4]
//   pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend device --import <device-run.json>
//   pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend fake
//
// Backends
//   rules-only  no model at all: the Pathology Lens rules (E2) and rules-only screening (E3, E4)
//   cloud       Firebase AI Logic, App Check enforced (apps/web/.env.local), the app's prompts and
//               schemas; models: JUDGE_MODEL, LENS_MODEL, COMPILER_MODEL (defaults: RESULTS.md picks)
//   device      replays a file written on a device (Chrome + Gemini Nano: apps/web/eval-runner.html)
//   fake        answers every task with its label; proves the pipeline end to end, never written
// Options
//   --only e1,e2,e3,e4   subset (default all; a device file decides for itself)
//   --dry-run            counts the model calls a real run would make; calls nothing, writes nothing
//   --passes 2           compile each E1 record twice (double-compile agreement, gate G4)
//   --no-write           print only
//   MAX_CALLS            cost cap (default 300): calls past it are not made and the run is marked
//                        incomplete, so it cannot reach the report card
// Writes results/<date>-<backend>.json, results/report-card.json (contract C6) and the generated
// section of RESULTS.md.
import { join } from 'node:path';
import * as prettier from 'prettier';
import { DEFAULT_CLOUD_MODELS, cloudBackend } from '../harness/node/cloud.ts';
import {
  ALL_BENCHMARKS,
  runEval,
  type BackendChoice,
  type BenchmarkKey,
} from '../harness/node/runner.ts';

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const value = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const BACKENDS: readonly BackendChoice[] = ['rules-only', 'fake', 'cloud', 'device'];
const backend = value('--backend') as BackendChoice | undefined;
if (!backend || !BACKENDS.includes(backend)) {
  console.error(
    `usage: run-eval.ts --backend <${BACKENDS.join('|')}> [--only e1,e2,e3,e4] [--dry-run] [--passes 2] [--import file] [--no-write]`,
  );
  process.exit(2);
}
const only = (value('--only')?.split(',') ?? ALL_BENCHMARKS) as BenchmarkKey[];
if (!only.every((k) => (ALL_BENCHMARKS as readonly string[]).includes(k))) {
  console.error(`--only takes ${ALL_BENCHMARKS.join(',')}`);
  process.exit(2);
}
const maxCalls = Number(process.env.MAX_CALLS ?? 300);
const passes = Number(value('--passes') ?? 1);
const here = import.meta.dirname;
const importFile = value('--import');

const models = {
  judge: process.env.JUDGE_MODEL ?? DEFAULT_CLOUD_MODELS.judge,
  lens: process.env.LENS_MODEL ?? DEFAULT_CLOUD_MODELS.lens,
  compile: process.env.COMPILER_MODEL ?? DEFAULT_CLOUD_MODELS.compile,
};

const usage = { calls: 0, input: 0, output: 0, thinking: 0 };
const outcome = await runEval({
  backend,
  only,
  dryRun: flag('--dry-run'),
  maxCalls: Number.isFinite(maxCalls) && maxCalls >= 0 ? maxCalls : 300,
  passes: passes === 2 ? 2 : 1,
  ...(importFile !== undefined && { importFile }),
  write: !flag('--no-write'),
  resultsDir: join(here, '..', 'results'),
  resultsMd: join(here, '..', 'RESULTS.md'),
  now: () => new Date(),
  log: (line) => console.log(line),
  // Written files follow the repository's Prettier config, so `pnpm format:check` stays clean.
  format: async (text, path) =>
    prettier.format(text, { ...(await prettier.resolveConfig(path)), filepath: path }),
  makeCloud: () =>
    cloudBackend(models, {
      add(u) {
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
    }),
});
if (usage.calls > 0)
  console.log(
    `usage: ${usage.calls} calls · input ${usage.input} tokens · output ${usage.output} · thinking ${usage.thinking}`,
  );
if (!flag('--dry-run') && outcome.result.e3 && !outcome.result.e3.metrics.complete)
  console.log(
    'E3 incomplete: raise MAX_CALLS or check the device file; the report card was not updated.',
  );
process.exit(0);
