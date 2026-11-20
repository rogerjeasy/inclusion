// Dev-only demo-pack judge (cost control). Opened at /demo-pack-runner.html on the Vite dev server
// by eval/scripts/build-demo-pack.ts when it runs with JUDGE=device. The script drives this page in
// Chrome with Gemini Nano and calls `window.inclusionDemoPackJudge(summary, batch)` once per question
// batch of the three synthetic demo patients: the app's own JudgePort (createAiLogicModels: the same
// prompt, schema, device session and timeout as screening), ONLY_ON_DEVICE. The script applies the
// app's fail-closed validator to every reply, exactly as for the cloud judge.
//
// Not part of the product: demo-pack-runner.html is not a Vite build input, so it never reaches the
// production bundle, and this module refuses to start outside a dev build. Its text is an operator
// tool's, not user-facing copy, so it is not in the i18n catalogs. Synthetic data only; the privacy
// ledger is an in-memory stub because no patient data exists here and nothing leaves the device.
import type { JudgeResult, LedgerPort } from '../application';
import { initFirebase } from '../infra/firebase';
import { createAiLogicModels } from '../infra/model';

if (!import.meta.env.DEV) throw new Error('The demo-pack judge exists in development builds only.');

type JudgeArgs = Parameters<ReturnType<typeof createAiLogicModels>['judge']['judge']>;

declare global {
  interface Window {
    /** Set once the on-device model is available; answers one batch on this device only. */
    inclusionDemoPackJudge?: (summary: JudgeArgs[0], batch: JudgeArgs[1]) => Promise<JudgeResult>;
    /** The label the pack records as its model, e.g. "Gemini Nano (Chrome 157)". */
    inclusionDemoPackModel?: string;
  }
}

const ledger: LedgerPort = {
  append: async () => {},
  list: async () => [],
  subscribe: () => () => {},
};
const { app } = initFirebase();
const models = createAiLogicModels(app, ledger, { cloudBackupEnabled: () => false });

const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
const MODEL = `Gemini Nano (Chrome ${chrome ?? '?'})`;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing`);
  return el as T;
};
const status = $('status');
const progress = $('progress');
const download = $<HTMLButtonElement>('download-model');
let answered = 0;

async function refreshAvailability(): Promise<void> {
  const a = await models.device.availability();
  status.textContent = `Gemini Nano: ${a}. ${MODEL}.`;
  download.disabled = a !== 'downloadable';
  if (a === 'available') {
    window.inclusionDemoPackModel = MODEL;
    window.inclusionDemoPackJudge = async (summary, batch) => {
      const result = await models.judge.judge(summary, batch, 'DEVICE_ONLY');
      progress.textContent = `${++answered} batches answered on this device`;
      return result;
    };
  }
}

download.addEventListener('click', () => {
  void models.device
    .download((f) => (progress.textContent = `Downloading Gemini Nano: ${Math.round(f * 100)}%`))
    .then(refreshAvailability);
});
void refreshAvailability();
