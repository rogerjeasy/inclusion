// The harness run, as scripts/run-eval.ts drives it: pick a backend, run E1-E4 under the cost
// controls, then write the run's result file, the Model Report Card and the RESULTS.md section.
// Everything that touches the network or the disk is injected, so tests run it with fakes.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { E1_BENCHMARK, E2_BENCHMARK, E3_BENCHMARK, E4_BENCHMARK, E4_INPUTS } from '../benchmarks';
import { parseDeviceRun, replayBackend } from '../device';
import { runE1 } from '../e1';
import { runE2 } from '../e2';
import { benchmarkSize, e3Pipeline, runE3 } from '../e3';
import { runE4 } from '../e4';
import { oracleBackend } from '../fakes';
import { CallMeter, type ModelBackend } from '../model';
import {
  CARD_BACKENDS,
  measuredRow,
  publishBlocker,
  renderSection,
  RUN_FORMAT,
  spliceSection,
  updateReportCard,
  type BenchmarkSizes,
  type CardBackend,
  type ReportCard,
  type RunResult,
} from '../report';

export type BackendChoice = 'rules-only' | 'fake' | 'cloud' | 'device';
export type BenchmarkKey = 'e1' | 'e2' | 'e3' | 'e4';
export const ALL_BENCHMARKS: readonly BenchmarkKey[] = ['e3', 'e4', 'e2', 'e1'];

export interface RunOptions {
  readonly backend: BackendChoice;
  readonly only: readonly BenchmarkKey[];
  readonly dryRun: boolean;
  readonly maxCalls: number;
  /** Compiles per trial in E1 (2 measures double-compile agreement, G4). */
  readonly passes: number;
  /** device: the inclusion-device-run-1 file to import. */
  readonly importFile?: string;
  /** false: print only (the fake backend never writes). */
  readonly write: boolean;
  readonly resultsDir: string;
  readonly resultsMd: string;
  readonly now: () => Date;
  readonly log: (line: string) => void;
  readonly makeCloud: () => Promise<ModelBackend>;
  /** Formats each written file (the CLI uses the repository's Prettier config). */
  readonly format?: (text: string, path: string) => Promise<string>;
}

export interface RunOutcome {
  readonly result: RunResult;
  readonly card: ReportCard | null;
  /** Why the report card was not updated, when it was not. */
  readonly cardBlocker: string | null;
  readonly written: readonly string[];
}

export const SIZES: BenchmarkSizes = {
  e1: {
    id: E1_BENCHMARK.id,
    trials: E1_BENCHMARK.trials.length,
    criteria: E1_BENCHMARK.trials.reduce((n, t) => n + t.criteria.length, 0),
  },
  e2: {
    id: E2_BENCHMARK.id,
    notes: E2_BENCHMARK.notes.length,
    facts: E2_BENCHMARK.notes.reduce(
      (n, x) =>
        n +
        Object.values(x.gold).filter((g) => !g.optional && (g.conflict || g.value != null)).length,
      0,
    ),
  },
  e3: {
    id: E3_BENCHMARK.id,
    patients: E3_BENCHMARK.patients.length,
    questions: benchmarkSize(E3_BENCHMARK),
  },
  e4: {
    id: E4_BENCHMARK.id,
    patients: E4_BENCHMARK.personas.length,
    trials: E4_INPUTS.trials.length,
  },
};

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

/** The latest result file per backend (`YYYY-MM-DD-<backend>.json`, newest date wins). */
/**
 * The latest result of each backend, per benchmark: a device run that covered only E3 keeps the
 * backend's earlier E2 result (with its own date), instead of hiding it. One entry per source file,
 * holding only the benchmarks it is the latest for.
 */
export function latestResults(dir: string): RunResult[] {
  if (!existsSync(dir)) return [];
  const KEYS = ['e1', 'e2', 'e3', 'e4'] as const;
  const files: { date: string; r: RunResult }[] = [];
  for (const f of readdirSync(dir).sort()) {
    const m = /^(\d{4}-\d{2}-\d{2})-(.+)\.json$/.exec(f);
    if (!m) continue;
    const r = readJson(join(dir, f)) as RunResult;
    if (r.format !== RUN_FORMAT) continue;
    files.push({ date: m[1] as string, r });
  }
  // backend -> benchmark -> the file that is latest for it
  const pick = new Map<string, Map<(typeof KEYS)[number], { date: string; r: RunResult }>>();
  for (const x of files) {
    const per = pick.get(x.r.backend) ?? new Map();
    for (const k of KEYS) {
      if (x.r[k] === undefined) continue;
      const prev = per.get(k);
      if (!prev || prev.date <= x.date) per.set(k, x);
    }
    pick.set(x.r.backend, per);
  }
  const out: RunResult[] = [];
  for (const per of pick.values()) {
    const bySource = new Map<RunResult, (typeof KEYS)[number][]>();
    for (const [k, x] of per) bySource.set(x.r, [...(bySource.get(x.r) ?? []), k]);
    for (const [r, keys] of bySource) {
      const kept: Record<string, unknown> = { ...r };
      for (const k of KEYS) if (!keys.includes(k)) delete kept[k];
      out.push(kept as unknown as RunResult);
    }
  }
  const order = (b: string) => {
    const i = (CARD_BACKENDS as readonly string[]).indexOf(b);
    return i < 0 ? 99 : i;
  };
  return out.sort(
    (a, b) => order(a.backend) - order(b.backend) || a.finishedAt.localeCompare(b.finishedAt),
  );
}

function pct(x: number | null | undefined): string {
  return x === null || x === undefined ? '-' : `${(x * 100).toFixed(1)}%`;
}

export async function runEval(o: RunOptions): Promise<RunOutcome> {
  const startedAt = o.now().toISOString();
  let backend: ModelBackend | null = null;
  let only = o.only;
  if (o.backend === 'fake')
    backend = oracleBackend({
      e1: E1_BENCHMARK,
      e2: E2_BENCHMARK,
      e3: E3_BENCHMARK,
      e4: E4_BENCHMARK,
    });
  // A dry run never calls the model, so it needs no Firebase app or credentials either.
  if (o.backend === 'cloud')
    backend = o.dryRun
      ? {
          id: 'cloud-judge',
          model: 'dry run',
          call: async () => ({ reply: { kind: 'ERROR', error: 'DRY_RUN' }, source: null }),
        }
      : await o.makeCloud();
  if (o.backend === 'device') {
    if (!o.importFile) throw new Error('--backend device needs --import <device-run.json>');
    const run = parseDeviceRun(readJson(o.importFile));
    backend = replayBackend(run);
    // A device run covers what its runner ran; E1 (the compiler) never runs on a device.
    const ids: Readonly<Record<BenchmarkKey, string>> = {
      e1: E1_BENCHMARK.id,
      e2: E2_BENCHMARK.id,
      e3: E3_BENCHMARK.id,
      e4: E4_BENCHMARK.id,
    };
    only = only.filter((k) => k !== 'e1' && run.benchmarks.includes(ids[k]));
    o.log(
      `device run: ${run.backend} · ${run.model} · ${run.device} · ${run.replies.length} replies`,
    );
  }
  const meter =
    backend === null ? null : new CallMeter(backend, { dryRun: o.dryRun, maxCalls: o.maxCalls });
  const id = (backend?.id ?? 'rules-only') as RunResult['backend'];

  const result: {
    -readonly [K in keyof RunResult]: RunResult[K];
  } = {
    format: RUN_FORMAT,
    backend: id,
    model: backend?.model ?? 'none (no model)',
    startedAt,
    finishedAt: startedAt,
    calls: { judge: 0, lens: 0, compile: 0, total: 0, capped: 0 },
  };
  if (only.includes('e3')) result.e3 = await runE3(E3_BENCHMARK, meter, e3Pipeline(id));
  if (only.includes('e4')) result.e4 = await runE4(E4_INPUTS, meter);
  if (only.includes('e2')) result.e2 = await runE2(E2_BENCHMARK, meter);
  if (only.includes('e1'))
    result.e1 =
      meter === null
        ? {
            notMeasured:
              'There is no rules-only compiler: compiling eligibility text needs the cloud model.',
          }
        : await runE1(E1_BENCHMARK, meter, { passes: o.passes });
  result.finishedAt = o.now().toISOString();
  result.calls = {
    ...(meter?.counts ?? { judge: 0, lens: 0, compile: 0 }),
    total: meter?.calls ?? 0,
    capped: meter?.capped ?? 0,
  };

  // ---- report ----
  const c = result.calls;
  o.log(`${o.dryRun ? 'DRY RUN, no model was called. ' : ''}${result.backend} · ${result.model}`);
  o.log(
    `model calls${o.dryRun ? ' a real run would make' : ''}: judge ${c.judge}, lens ${c.lens}, compile ${c.compile} = ${c.total}` +
      ` (MAX_CALLS ${o.maxCalls}${c.capped ? `, ${c.capped} more were capped` : ''})`,
  );
  if (o.dryRun) return { result, card: null, cardBlocker: 'dry run', written: [] };
  if (result.e3) {
    const m = result.e3.metrics;
    o.log(
      `E3 ${E3_BENCHMARK.id}: n=${m.measured}/${m.n} agreement ${pct(m.agreement)} · unsafe ${pct(m.unsafeErrorRate)} · wrong exclusions ${pct(m.wrongExclusionRate)} · unknown ${pct(m.unknownRate)} · model errors ${m.modelErrors}`,
    );
  }
  if (result.e4) {
    const m = result.e4.metrics;
    o.log(
      `E4 ${E4_BENCHMARK.id}: ${m.pairs} patient-trial pairs · groups ${pct(m.groupAgreement)} · unsafe ${m.unsafe} · lost ${m.lost} · exact order ${m.exactOrder}/${m.measured} · NDCG@10 ${m.meanNdcg10 ?? '-'}`,
    );
  }
  for (const [reader, r] of Object.entries(result.e2?.readers ?? {})) {
    const m = r.metrics;
    o.log(
      `E2 ${E2_BENCHMARK.id} (${reader}): ${m.facts} facts · exact ${pct(m.accuracy)} · flagged ${m.flagged} · missed ${m.missed} · wrong ${m.wrong} · unknown kept ${pct(m.correctUnknownRate)} · spurious ${m.spurious}`,
    );
  }
  if (result.e1 && 'metrics' in result.e1) {
    const m = result.e1.metrics;
    o.log(
      `E1 ${E1_BENCHMARK.id}: recall ${pct(m.hardRecall)} · precision ${pct(m.hardPrecision)} · spans ${pct(m.spanGrounding)} · questions ${pct(m.softCoverage)} · traps ${pct(m.trapHandling)}`,
    );
  } else if (result.e1) o.log(`E1: not measured. ${result.e1.notMeasured}`);

  if (!o.write || o.backend === 'fake') {
    o.log('nothing written (fake backend or --no-write).');
    return { result, card: null, cardBlocker: 'not written', written: [] };
  }

  // ---- write ----
  mkdirSync(o.resultsDir, { recursive: true });
  const written: string[] = [];
  const put = async (path: string, text: string) => {
    writeFileSync(path, o.format ? await o.format(text, path) : text);
    written.push(path);
  };
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
  await put(
    join(o.resultsDir, `${result.finishedAt.slice(0, 10)}-${result.backend}.json`),
    json(result),
  );

  const cardPath = join(o.resultsDir, 'report-card.json');
  const before = existsSync(cardPath) ? (readJson(cardPath) as ReportCard) : null;
  const fallback = { benchmark: E3_BENCHMARK.id, size: SIZES.e3.questions };
  let cardBlocker: string | null = result.e3
    ? publishBlocker(result.backend, result.e3)
    : 'E3 did not run';
  const cardBackend = result.backend as CardBackend;
  if (cardBlocker === null && !(CARD_BACKENDS as readonly string[]).includes(cardBackend))
    cardBlocker = `${result.backend} is not a report-card backend`;
  const card = updateReportCard(
    before,
    cardBlocker === null && result.e3
      ? {
          row: measuredRow(cardBackend, result.model, result.e3, result.finishedAt),
          benchmark: E3_BENCHMARK.id,
          size: SIZES.e3.questions,
        }
      : null,
    result.finishedAt,
    fallback,
  );
  await put(cardPath, json(card));
  o.log(
    cardBlocker === null
      ? `report card: ${result.backend} row updated`
      : `report card: ${result.backend} row NOT updated (${cardBlocker})`,
  );

  const md = existsSync(o.resultsMd) ? readFileSync(o.resultsMd, 'utf8') : '# Evaluation results\n';
  await put(
    o.resultsMd,
    spliceSection(md, renderSection(SIZES, card, latestResults(o.resultsDir))),
  );
  for (const w of written) o.log(`wrote ${w}`);
  return { result, card, cardBlocker, written };
}
