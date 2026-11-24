// Demo pack (cost control): answers the trial questions of the three synthetic demo patients ONCE per
// trial bundle, so no demo ever calls a cloud model. It runs the app's own screening (same engine,
// same de-identified summary, same prompt, same fail-closed validator) with the cloud judge model,
// and publishes the verdicts as public data next to the bundle:
//   /bundles/oncology-us-v{N}.demo.json
// Every model reply is cached in Firestore (demoPackCache, keyed by model + exact prompt), so a
// weekly rebuild only pays for questions that are new or changed. After publishing, it rebuilds the
// public site's showcase so it uses the new answers. Run it after each bundle build:
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> [MAX_CALLS=600] pnpm --filter @inclusion/eval exec tsx \
//     scripts/build-demo-pack.ts [--dry-run | --no-publish]
// With JUDGE=device the questions are answered by Gemini Nano in Chrome instead, at no cost: the
// script drives the dev-only page apps/web/demo-pack-runner.html (pnpm dev:web) in a Chrome profile
// whose on-device model is downloaded, and that page calls the app's own on-device judge:
//   JUDGE=device CHROME_PROFILE=<dir> [RUNNER_URL=http://localhost:5173/demo-pack-runner.html] \
//     GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/eval exec tsx scripts/build-demo-pack.ts
// The pack records which model answered each question, and the de-identified summary each patient's
// answers were computed from (the app uses an answer only while its summary is still the same).
// Earlier models' cached replies are reused too: CACHE_MODELS="<model>,<model>" lists the models
// whose cached replies (same exact prompt) count as answers. --cache-only asks no model at all and
// publishes what the cache already answers (no cost; the rest is answered live in the demo).
// Only synthetic patients and public trial text are involved; nothing about a real person.
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import type { CriteriaProgram } from '../../apps/web/src/domain';
import { buildJudgePrompt, JUDGE_RESPONSE_SCHEMA, summarize } from '../../apps/web/src/domain';
import { factsSignature } from '../../apps/web/src/application/patient/demoPack.ts';
import type { JudgePort, JudgeResult } from '../../apps/web/src/application/patient/ports.ts';
import { runScreening } from '../../apps/web/src/application/patient/screening.ts';
import { confirmAll, engineFacts, forge } from '../../apps/web/src/records/facts.ts';
import { mapFhir, parseFhirText } from '../../apps/web/src/records/fhir.ts';
import { createZipIndex } from '../../apps/web/src/records/geo/zip.ts';
import { ZIP_CENTROIDS } from '../../apps/web/src/records/geo/zipCentroids.data.ts';
import { SAMPLE_PATIENTS } from '../../apps/web/src/records/samples.ts';
import { publishShowcase } from '../../functions/src/bundle/showcase.ts';

import { bundleBucket, clientApp, db, env, Usage } from './lib/operator.ts';

/** Who answers: the cloud judge (default) or Gemini Nano in Chrome (JUDGE=device, no cost). */
const JUDGE = process.env.JUDGE === 'device' ? 'device' : 'cloud';
/** Cost cap: at most this many uncached cloud calls per run; the rest stays unanswered. */
const MAX_CALLS = Number(process.env.MAX_CALLS ?? 600);
const DRY_RUN = process.argv.includes('--dry-run');
/** Ask no model: publish only what the cache already answers for these exact prompts. */
const CACHE_ONLY = process.argv.includes('--cache-only');
/** Answer and cache every question, report the groups, but publish nothing (review first). */
const NO_PUBLISH = process.argv.includes('--no-publish');
/** The production web app (it serves the published manifest the pack must match). */
const ORIGIN = process.env.ORIGIN ?? 'https://inclusion-2fd28-app.web.app';

const usage = new Usage();
let hits = 0;
let misses = 0;
let capped = 0;
let failed = 0;
let deviceCalls = 0;
/** The first model error, as status text only (never the prompt), so a broken run says why. */
let firstError = '';

// ---- the published bundle: its version, and its trials as compiled ----
const manifest = (await (await fetch(`${ORIGIN}/bundles/oncology-us.json`)).json()) as {
  version: number;
  trials: number;
  gzipBytes: number;
  builtAt: string;
};
const programs = (await db.collection('trials').where('status', '==', 'PUBLISHED').get()).docs
  .map((d) => d.data().program as CriteriaProgram)
  .filter((p) => p && Array.isArray(p.soft));
console.log(
  `bundle v${manifest.version}: ${programs.length} published trials (manifest says ${manifest.trials})`,
);

/** One uncached question batch, asked of the chosen judge: the reply text, or an error code. */
type Ask = (
  prompt: string,
  summary: Parameters<JudgePort['judge']>[0],
  batch: Parameters<JudgePort['judge']>[1],
) => Promise<{ text: string } | { error: string }>;

async function cloudJudge(): Promise<{ model: string; ask: Ask; close: () => Promise<void> }> {
  const name = process.env.MODEL ?? env('VITE_AI_JUDGE_CLOUD_MODEL');
  const model = getGenerativeModel(getAI(clientApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: name,
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: JUDGE_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
        temperature: 0,
      },
    },
  });
  return {
    model: name,
    close: async () => {},
    ask: async (prompt) => {
      if (usage.calls >= MAX_CALLS) return { error: 'CAPPED' };
      try {
        const res = await model.generateContent(prompt);
        usage.add(res.response.usageMetadata);
        return { text: res.response.text() };
      } catch (e) {
        const m = /\[(\d{3}) [^\]]*\]\s*([^.]*)/.exec(e instanceof Error ? e.message : '');
        return { error: m ? `${m[1]} ${m[2]}`.slice(0, 160) : 'unknown error' };
      }
    },
  };
}

/** What apps/web/src/devtools/demoPackRunner.ts puts on the runner page's window. */
interface RunnerGlobals {
  inclusionDemoPackJudge?: (
    summary: Parameters<JudgePort['judge']>[0],
    batch: Parameters<JudgePort['judge']>[1],
  ) => Promise<JudgeResult>;
  inclusionDemoPackModel?: string;
}

/** Gemini Nano in real Chrome, through the app's own on-device judge on the dev-only runner page. */
async function deviceJudge(): Promise<{ model: string; ask: Ask; close: () => Promise<void> }> {
  const profile = process.env.CHROME_PROFILE;
  if (!profile) throw new Error('JUDGE=device needs CHROME_PROFILE: a Chrome profile directory');
  const { chromium } = await import('playwright-core');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: false,
    // The on-device model arrives through Chrome's component updater.
    ignoreDefaultArgs: ['--disable-component-update', '--disable-background-networking'],
    args: [
      '--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano',
    ],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(0);
  await page.goto(process.env.RUNNER_URL ?? 'http://localhost:5173/demo-pack-runner.html');
  const ready = () =>
    page.waitForFunction(
      () => (globalThis as unknown as RunnerGlobals).inclusionDemoPackJudge !== undefined,
      null,
      { timeout: 120_000 },
    );
  try {
    await ready();
  } catch {
    const status = await page.locator('#status').innerText();
    await context.close();
    throw new Error(`the on-device model is not ready in that profile (${status})`);
  }
  const model = await page.evaluate(
    () => (globalThis as unknown as RunnerGlobals).inclusionDemoPackModel ?? 'Gemini Nano (Chrome)',
  );
  return {
    model,
    close: () => context.close(),
    ask: async (_prompt, summary, batch) => {
      deviceCalls++;
      const once = () =>
        page.evaluate(
          ([s, b]) => {
            const judge = (globalThis as unknown as RunnerGlobals).inclusionDemoPackJudge;
            if (!judge) throw new Error('the on-device judge went away');
            return judge(s, b);
          },
          [summary, batch] as const,
        );
      let result: JudgeResult;
      try {
        result = await once();
      } catch {
        // The dev server reloaded the page (a source file changed): wait for the judge, ask again.
        await ready().catch(() => page.reload().then(ready));
        result = await once();
      }
      const { reply, source } = result;
      if (source !== 'ON_DEVICE') return { error: `answered by ${source ?? 'nothing'}` };
      if (reply.kind === 'TEXT') return { text: reply.text };
      return { error: reply.kind === 'ERROR' ? reply.error : 'unexpected tool reply' };
    },
  };
}

const backend =
  DRY_RUN || CACHE_ONLY ? null : JUDGE === 'device' ? await deviceJudge() : await cloudJudge();
const MODEL =
  backend?.model ??
  process.env.MODEL ??
  (JUDGE === 'device' ? 'Gemini Nano (Chrome)' : env('VITE_AI_JUDGE_CLOUD_MODEL'));
const SOURCE = JUDGE === 'device' ? 'ON_DEVICE' : 'IN_CLOUD';
/** The models whose cached replies count: this run's model first, then CACHE_MODELS in order. */
const CACHE_MODEL_LIST = [
  MODEL,
  ...(process.env.CACHE_MODELS ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && m !== MODEL),
];
/** Which model answered each question (qhash), for the pack's answeredBy. */
const answeredBy = new Map<string, string>();
const remember = (batch: Parameters<JudgePort['judge']>[1], model: string) => {
  for (const q of batch.questions) answeredBy.set(q.qhash, model);
};

// ---- the judge, behind an exact-prompt cache ----
const judge: JudgePort = {
  async judge(summary, batch): Promise<JudgeResult> {
    const prompt = buildJudgePrompt(summary, batch);
    const keyFor = (model: string) =>
      createHash('sha256').update(`${model}\n${prompt}`).digest('hex');
    const ref = db.collection('demoPackCache').doc(keyFor(MODEL));
    for (const model of CACHE_MODEL_LIST) {
      const cached = (await db.collection('demoPackCache').doc(keyFor(model)).get()).data();
      if (typeof cached?.reply === 'string') {
        hits++;
        remember(batch, model);
        const source = model.startsWith('Gemini Nano') ? 'ON_DEVICE' : 'IN_CLOUD';
        return { reply: { kind: 'TEXT', text: cached.reply }, source };
      }
    }
    misses++;
    const answer = backend ? await backend.ask(prompt, summary, batch) : { error: 'CAPPED' };
    if ('error' in answer) {
      // Not cacheable: the question stays open in the pack and is retried next run.
      if (answer.error === 'CAPPED') capped++;
      else {
        failed++;
        firstError ||= answer.error;
      }
      return { reply: { kind: 'ERROR', error: 'BUSY' }, source: null };
    }
    await ref.set({ reply: answer.text, model: MODEL, at: FieldValue.serverTimestamp() });
    remember(batch, MODEL);
    return { reply: { kind: 'TEXT', text: answer.text }, source: SOURCE };
  },
};

// ---- each synthetic patient, exactly as a demo loads it and taps "Confirm all" ----
const zip = createZipIndex(ZIP_CENTROIDS);
const now = new Date();
const today = now.toISOString().slice(0, 10);
const samples: Record<
  string,
  {
    signature: string;
    verdicts: Record<string, string>;
    summary: string;
    answeredBy: Record<string, number>;
  }
> = {};
const models: string[] = [];
const modelIndex = (m: string) => {
  const i = models.indexOf(m);
  return i >= 0 ? i : models.push(m) - 1;
};
for (const s of SAMPLE_PATIENTS) {
  const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), today);
  const at = now.toISOString();
  const facts = engineFacts(confirmAll(forge({}, [...imp.candidates, ...s.intake], at), at));
  const point = zip.lookup(s.zip);
  const out = await runScreening({
    facts,
    programs,
    profile: point ? { lat: point.lat, lon: point.lon, radiusKm: s.radiusKm } : null,
    verdicts: {},
    now: today,
    mode: 'CLOUD_BACKUP',
    judge,
    rounds: 4,
  });
  const by: Record<string, number> = {};
  for (const q of Object.keys(out.verdicts)) {
    const m = answeredBy.get(q);
    if (m !== undefined) by[q] = modelIndex(m);
  }
  samples[s.id] = {
    signature: factsSignature(facts),
    verdicts: out.verdicts,
    // Exactly what the model saw: the app uses these answers only while its summary is the same.
    summary: summarize(facts, today).text,
    answeredBy: by,
  };
  const groups = { POSSIBLE_MATCH: 0, NEEDS_CONVERSATION: 0, NOT_A_MATCH: 0 };
  for (const t of out.results.trials) groups[t.group]++;
  console.log(
    `${s.id}: ${Object.keys(out.verdicts).length} answers · ${JSON.stringify(groups)} · ${out.results.excluded.length} out of area`,
  );
}

const pack = {
  v: 1,
  bundleVersion: manifest.version,
  builtAt: now.toISOString(),
  model: models.length === 1 ? (models[0] ?? MODEL) : models.length > 1 ? models.join(' + ') : MODEL,
  models,
  samples,
};
console.log(
  `cache: ${hits} hits, ${misses} misses${capped ? `, ${capped} left open (${DRY_RUN ? 'dry run' : `MAX_CALLS=${MAX_CALLS}`})` : ''}`,
);
console.log(
  JUDGE === 'device' ? `usage: ${deviceCalls} calls on this device (no cost)` : `usage: ${usage}`,
);
if (failed > 0) console.log(`model errors: ${failed} (first: ${firstError})`);
const answered = Object.values(samples).reduce((n, s) => n + Object.keys(s.verdicts).length, 0);
await backend?.close();
if (!DRY_RUN && answered === 0) {
  // An empty pack is worse than none: the app would treat the demo as prepared. Leave it unpublished.
  console.log('not published: no question was answered');
  process.exit(1);
}
if (NO_PUBLISH)
  console.log('not published (--no-publish): the answers are cached for the next run');
if (!DRY_RUN && !NO_PUBLISH) {
  await bundleBucket()
    .file(`oncology-us-v${manifest.version}.demo.json`)
    .save(JSON.stringify(pack), { contentType: 'application/json', resumable: false });
  console.log(`published ${ORIGIN}/bundles/oncology-us-v${manifest.version}.demo.json`);
  // The showcase reads the pack it just published, so possible matches reach the public site.
  console.log(`showcase: ${await publishShowcase(bundleBucket(), manifest, programs, now)}`);
}
process.exit(0);
