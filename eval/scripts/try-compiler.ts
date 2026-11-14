// Smoke test of the compiler prompt on real registry records (public data) through Firebase AI Logic.
//   pnpm --filter @inclusion/eval exec tsx scripts/try-compiler.ts <ctgov-page.json> <outDir> [n]
// Assembles each reply and reports gate G1 (schema) and G3 (verbatim spans) without writing anything.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeApp } from 'firebase/app';
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import {
  assemble,
  COMPILER_RESPONSE_SCHEMA,
  compilerPrompt,
  DEFAULT_COMPILER_VERSION,
  isVerbatimSpan,
  normalizeText,
  parseCompilerOutput,
  parsePage,
  projectStudy,
  registryText,
  sourceHash,
} from '@inclusion/trials';

const [pagePath, outDir, nArg] = process.argv.slice(2);
if (!pagePath || !outDir) throw new Error('usage: try-compiler.ts <page.json> <outDir> [n]');
const repo = join(import.meta.dirname, '..', '..');
const env = Object.fromEntries(
  readFileSync(join(repo, 'apps/web/.env.local'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => [m[1], m[2]]),
);
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
initializeAppCheck(app, {
  isTokenAutoRefreshEnabled: false,
  provider: new CustomProvider({
    getToken: async () => {
      const url = `https://firebaseappcheck.googleapis.com/v1/projects/${env.VITE_FIREBASE_PROJECT_ID}/apps/${env.VITE_FIREBASE_APP_ID}:exchangeDebugToken?key=${env.VITE_FIREBASE_API_KEY}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ debugToken: env.VITE_APPCHECK_DEBUG_TOKEN }),
      });
      const d = (await r.json()) as { token?: string; ttl?: string };
      if (!d.token) throw new Error('App Check debug exchange failed');
      return { token: d.token, expireTimeMillis: Date.now() + 50 * 60 * 1000 };
    },
  }),
});
const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: {
    model: process.env.MODEL ?? 'gemini-4-argon',
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: COMPILER_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
    },
  },
});

const studies = parsePage(JSON.parse(readFileSync(pagePath, 'utf8')))
  .studies.map(projectStudy)
  .filter((s) => s !== undefined)
  .slice(0, Number(nArg ?? 3));

for (const study of studies) {
  const t0 = performance.now();
  const res = await model.generateContent(compilerPrompt(study, DEFAULT_COMPILER_VERSION));
  const ms = Math.round(performance.now() - t0);
  const text = res.response.text();
  writeFileSync(join(outDir, `${study.nctId}.json`), text);
  const output = parseCompilerOutput(text);
  if (!output) {
    console.log(study.nctId, ms, 'ms', 'NOT JSON');
    continue;
  }
  const { program, issues } = await assemble({
    study,
    sourceHash: await sourceHash(study),
    compilerVersion: DEFAULT_COMPILER_VERSION,
    output,
  });
  const norm = normalizeText(registryText(study));
  const spans = [...program.hard, ...program.soft, ...program.burden].map((i) => i.span);
  const bad = spans.filter((s) => !isVerbatimSpan(s, norm));
  console.log(study.nctId, `${ms} ms`, {
    g1: validateCriteriaProgram(program).ok,
    hard: program.hard.length,
    soft: program.soft.length,
    burden: program.burden.length,
    scope: program.scope,
    spansOk: `${spans.length - bad.length}/${spans.length}`,
    issues: issues.map((i) => `${i.where}${i.index ?? ''}:${i.code}`),
  });
  for (const b of bad) console.log('   non-verbatim span:', JSON.stringify(b).slice(0, 160));
}
process.exit(0);
