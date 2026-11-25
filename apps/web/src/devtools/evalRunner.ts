// Dev-only on-device evaluation runner (OPS-08). Opened at /eval-runner.html on the Vite dev server
// (pnpm dev:web) in Chrome with Gemini Nano. It runs the evaluation benchmarks through the app's
// own model adapters, ONLY_ON_DEVICE:
//   E3: the app's pipeline. The rules settler answers what it can; every remaining batch goes to the
//       app's JudgePort (createAiLogicModels: buildJudgePrompt, device session, timeout), exactly as
//       screening calls it; every definite answer then goes to JudgePort.audit, one at a time;
//   E2: every synthetic note goes to the app's DeviceModelPort.readText with the lens prompt.
// It saves only the raw replies (inclusion-device-run-1) for eval/scripts/run-eval.ts to re-score;
// the numbers shown here are a preview from the same scorer.
//
// Not part of the product: eval-runner.html is not a Vite build input, so it never reaches the
// production bundle, and this module refuses to start outside a dev build. Its text is an operator
// tool's, not user-facing copy, so it is not in the i18n catalogs. Synthetic data only; the privacy
// ledger is an in-memory stub because no patient data exists here and nothing leaves the device.
import e2Data from '../../../../eval/benchmarks/e2-notes.json' with { type: 'json' };
import e3Data from '../../../../eval/benchmarks/e3-judge.json' with { type: 'json' };
import {
  DEVICE_RUN_FORMAT,
  replayBackend,
  type DeviceReply,
  type DeviceRun,
} from '../../../../eval/harness/device';
import { planE2, runE2, type NotesBenchmark } from '../../../../eval/harness/e2';
import {
  auditTasks,
  E3_PIPELINE,
  planE3,
  runE3,
  type JudgeBenchmark,
} from '../../../../eval/harness/e3';
import { promptHash, type ReplyError } from '../../../../eval/harness/model';
import type { LedgerPort } from '../application';
import { MAX_BATCH_SIZE } from '../domain';
import { initFirebase } from '../infra/firebase';
import { createAiLogicModels } from '../infra/model';

if (!import.meta.env.DEV)
  throw new Error('The evaluation runner exists in development builds only.');

const E2 = e2Data as unknown as NotesBenchmark;
const E3 = e3Data as unknown as JudgeBenchmark;

const ledger: LedgerPort = {
  append: async () => {},
  list: async () => [],
  subscribe: () => () => {},
};
const { app } = initFirebase();
const models = createAiLogicModels(app, ledger, { cloudBackupEnabled: () => false });

const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
const platform =
  (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
  'unknown OS';
const MODEL = `Gemini Nano (Chrome ${chrome ?? '?'})`;
const DEVICE = `Chrome ${chrome ?? '?'} on ${platform}`;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing`);
  return el as T;
};
const status = $('status');
const progress = $('progress');
const summary = $('summary');
const buttons = ['download-model', 'run-e3', 'run-e2', 'run-both', 'save'].map((id) =>
  $<HTMLButtonElement>(id),
);

let replies: DeviceReply[] = [];
let ran: string[] = [];
let startedAt = '';

const code = (e: unknown): ReplyError => {
  const t = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/timeout/i.test(t)) return 'TIMEOUT';
  if (/busy|unavailable/i.test(t)) return 'BUSY';
  return 'SDK';
};

async function refreshAvailability(): Promise<boolean> {
  const a = await models.device.availability();
  status.textContent = `Gemini Nano: ${a}. ${MODEL}.`;
  const ready = a === 'available';
  for (const b of buttons) b.disabled = b.id === 'download-model' ? a !== 'downloadable' : !ready;
  $<HTMLButtonElement>('save').disabled = replies.length === 0;
  return ready;
}

async function runE3OnDevice(): Promise<void> {
  const batches = planE3(E3, MAX_BATCH_SIZE, E3_PIPELINE);
  const audit = models.judge.audit?.bind(models.judge);
  for (const [i, b] of batches.entries()) {
    progress.textContent = `E3: batch ${i + 1} of ${batches.length}`;
    let t0 = performance.now();
    const { reply, source } = await models.judge.judge(b.summary, b.batch, 'DEVICE_ONLY');
    replies.push({
      kind: 'judge',
      id: b.task.id,
      promptHash: promptHash(b.task.prompt),
      reply,
      source,
      ms: Math.round(performance.now() - t0),
    });
    if (!audit) continue;
    for (const a of auditTasks(b, { reply, source })) {
      progress.textContent = `E3: batch ${i + 1} of ${batches.length}, audit ${a.question.label}`;
      t0 = performance.now();
      const r = await audit(b.summary, a.question);
      replies.push({
        kind: 'judge',
        id: a.task.id,
        promptHash: promptHash(a.task.prompt),
        reply: r.reply,
        source: r.source,
        ms: Math.round(performance.now() - t0),
      });
    }
  }
  ran.push(E3.id);
}

async function runE2OnDevice(): Promise<void> {
  const tasks = planE2(E2);
  for (const [i, { task }] of tasks.entries()) {
    progress.textContent = `E2: note ${i + 1} of ${tasks.length}`;
    const t0 = performance.now();
    let reply: DeviceReply['reply'];
    let source: DeviceReply['source'] = null;
    try {
      reply = { kind: 'TEXT', text: await models.device.readText(task.prompt, task.schema) };
      source = 'ON_DEVICE';
    } catch (e) {
      reply = { kind: 'ERROR', error: code(e) };
    }
    replies.push({
      kind: 'lens',
      id: task.id,
      promptHash: promptHash(task.prompt),
      reply,
      source,
      ms: Math.round(performance.now() - t0),
    });
  }
  ran.push(E2.id);
}

function deviceRun(): DeviceRun {
  return {
    format: DEVICE_RUN_FORMAT,
    backend: 'gemini-nano-web',
    model: MODEL,
    device: DEVICE,
    startedAt,
    finishedAt: new Date().toISOString(),
    benchmarks: ran,
    replies,
  };
}

const pct = (x: number | null | undefined) =>
  x === null || x === undefined ? '-' : `${(x * 100).toFixed(1)}%`;

async function preview(): Promise<void> {
  const run = deviceRun();
  const lines: string[] = [`${run.replies.length} replies recorded (${run.benchmarks.join(', ')})`];
  if (run.benchmarks.includes(E3.id)) {
    const m = (await runE3(E3, replayBackend(run), E3_PIPELINE)).metrics;
    lines.push(
      `E3 preview: agreement ${pct(m.agreement)}, unsafe ${pct(m.unsafeErrorRate)}, unknown ${pct(m.unknownRate)}, model errors ${m.modelErrors}, n ${m.measured}/${m.n}`,
    );
  }
  if (run.benchmarks.includes(E2.id)) {
    const m = (await runE2(E2, replayBackend(run))).readers.model?.metrics;
    lines.push(`E2 preview (lens model): exact ${pct(m?.accuracy)}, wrong ${m?.wrong ?? '-'}`);
  }
  lines.push('Save the file and import it: run-eval.ts --backend device --import <file>');
  summary.textContent = lines.join('\n');
}

async function run(which: readonly ('e3' | 'e2')[]): Promise<void> {
  if (!(await refreshAvailability())) return;
  for (const b of buttons) b.disabled = true;
  replies = [];
  ran = [];
  startedAt = new Date().toISOString();
  try {
    if (which.includes('e3')) await runE3OnDevice();
    if (which.includes('e2')) await runE2OnDevice();
    progress.textContent = 'Done.';
    await preview();
  } catch (e) {
    progress.textContent = `Stopped: ${code(e)}`;
  } finally {
    await refreshAvailability();
  }
}

function save(): void {
  const blob = new Blob([`${JSON.stringify(deviceRun(), null, 2)}\n`], {
    type: 'application/json',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `device-run-${startedAt.slice(0, 10)}-gemini-nano-web.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

$('download-model').addEventListener('click', () => {
  void models.device
    .download((f) => (progress.textContent = `Downloading Gemini Nano: ${Math.round(f * 100)}%`))
    .then(refreshAvailability);
});
$('run-e3').addEventListener('click', () => void run(['e3']));
$('run-e2').addEventListener('click', () => void run(['e2']));
$('run-both').addEventListener('click', () => void run(['e3', 'e2']));
$('save').addEventListener('click', save);
void refreshAvailability();
