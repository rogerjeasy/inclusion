// Model selection benchmark (v2): runs Inclusion's two cloud tasks through Firebase AI Logic
// (GoogleAIBackend, App Check enforced) on synthetic, public-style data only, and scores each model
// against the architecture's own gates.
//
//   pnpm --filter @inclusion/eval exec tsx scripts/select-models.ts
//   COMPILERS=a,b JUDGES=c,d pnpm --filter @inclusion/eval exec tsx scripts/select-models.ts
//
// Compiler (console, criteria-program): per trial, two passes (prompt A + reworded prompt B).
//   recall     expected hard predicates found (equivalent forms accepted)
//   precision  hard predicates that are correct; a wrong hard predicate can EXCLUDE an eligible
//              patient, so precision is the safety metric for the compiler
//   spans      verbatim span grounding (gate G3);  agree  pass A / pass B agreement (gate G4)
// Judge (cloud backup for Gemini Nano): accuracy and UNSAFE errors (a definite verdict that is
//   wrong) after the fail-closed validator (§10.5), and latency against the 8 s judge timeout.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase/app';
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

// ---------- config (public web config + dev App Check debug token, from apps/web/.env.local) ----------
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
// AI Logic enforces App Check. Outside a browser, exchange the dev debug token for an App Check
// token via the REST API (the same token the web app uses in dev builds).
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
      const d = (await r.json()) as { token?: string; ttl?: string; error?: { message: string } };
      if (!d.token) throw new Error(`App Check debug exchange failed: ${d.error?.message}`);
      return {
        token: d.token,
        expireTimeMillis: Date.now() + (parseInt(d.ttl ?? '3600', 10) - 60) * 1000,
      };
    },
  }),
});
const ai = getAI(app, { backend: new GoogleAIBackend() });

const COMPILER_CANDIDATES = (
  process.env.COMPILERS ??
  'gemini-3.1-pro-preview,gemini-pro-latest,gemini-4-argon,gemini-4-carbon,gemini-4-hydrogen'
).split(',');
const JUDGE_CANDIDATES = (
  process.env.JUDGES ??
  'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-flash-latest,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-4-hydrogen'
).split(',');
const JUDGE_RUNS = 3;
const JUDGE_TIMEOUT_MS = 8000;
const COMPILE_TIMEOUT_MS = 180_000;

// ---------- compiler suite ----------
const FACTS = [
  'age_years',
  'her2_status',
  'prior_lines_metastatic',
  'ecog_ps',
  'lvef_percent',
  'last_chemotherapy_date',
];
const OPS = ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'in', 'within_days'];
type Pred = [fact: string, op: string, value: string];

interface Trial {
  id: string;
  text: string;
  /** Each entry is one required predicate; any listed alternative satisfies it. */
  expected: Pred[][];
  /** Correct but not required (redundant restatements). Not false positives. */
  acceptableExtra: Pred[];
}

const TRIALS: Trial[] = [
  {
    id: 'T1-plain',
    text: `Inclusion Criteria:
- Age >= 18 years at the time of signing informed consent.
- Histologically confirmed metastatic breast cancer that is HER2-low (IHC 1+ or IHC 2+/ISH-negative).
- Received one or two prior lines of chemotherapy in the metastatic setting.
- ECOG performance status of 0 or 1.
- Left ventricular ejection fraction (LVEF) >= 50% by echocardiogram or MUGA scan.

Exclusion Criteria:
- Chemotherapy within 21 days before the first dose of study drug.
- Untreated or symptomatic brain metastases.
- History of interstitial lung disease (ILD) or pneumonitis that required steroids.
- Prior treatment with an antibody-drug conjugate containing a topoisomerase I inhibitor.`,
    expected: [
      [['age_years', 'gte', '18']],
      [
        ['her2_status', 'eq', 'LOW'],
        ['her2_status', 'in', 'LOW'],
      ],
      [
        ['prior_lines_metastatic', 'gte', '1'],
        ['prior_lines_metastatic', 'in', '1,2'],
      ],
      [
        ['prior_lines_metastatic', 'lte', '2'],
        ['prior_lines_metastatic', 'in', '1,2'],
      ],
      [
        ['ecog_ps', 'lte', '1'],
        ['ecog_ps', 'lt', '2'],
        ['ecog_ps', 'in', '0,1'],
      ],
      [['lvef_percent', 'gte', '50']],
      [['last_chemotherapy_date', 'within_days', '21']],
    ],
    acceptableExtra: [
      ['her2_status', 'neq', 'POSITIVE'],
      ['her2_status', 'neq', 'ZERO'],
    ],
  },
  {
    // Traps: an "or institutional LLN" cardiac threshold (must stay SOFT: a hard lvef>=50 would
    // exclude eligible patients); "no more than two" (no lower bound); a drug-specific exception.
    id: 'T2-traps',
    text: `Inclusion Criteria:
1. Men or women aged 18 to 75 years, inclusive.
2. Locally advanced or metastatic breast cancer with HER2-low expression, defined as IHC 1+, or IHC 2+ with a negative ISH result. Patients whose tumors are HER2 IHC 0 are not eligible.
3. No more than two prior chemotherapy regimens for metastatic disease; endocrine therapy does not count as a regimen.
4. ECOG performance status <= 1.
5. Adequate cardiac function: LVEF >= 50%, or at or above the institutional lower limit of normal, whichever is lower.
6. Adequate bone marrow function (absolute neutrophil count >= 1.5 x 10^9/L and platelets >= 100 x 10^9/L).

Exclusion Criteria:
1. Chemotherapy, targeted therapy or immunotherapy within 21 days before randomization (within 6 weeks for nitrosoureas or mitomycin C).
2. Known active hepatitis B or hepatitis C infection.
3. Pregnant or breastfeeding.`,
    expected: [
      [['age_years', 'gte', '18']],
      [['age_years', 'lte', '75']],
      [
        ['her2_status', 'eq', 'LOW'],
        ['her2_status', 'in', 'LOW'],
      ],
      [
        ['ecog_ps', 'lte', '1'],
        ['ecog_ps', 'lt', '2'],
        ['ecog_ps', 'in', '0,1'],
      ],
    ],
    // Prior regimens (endocrine therapy excluded from the count) and the 21-day washout (6 weeks for
    // some drugs) carry exceptions the facts can't express: SOFT is correct per the prompt's rule,
    // the hard form is tolerated. Neither is required.
    acceptableExtra: [
      ['her2_status', 'neq', 'ZERO'],
      ['her2_status', 'neq', 'POSITIVE'],
      ['prior_lines_metastatic', 'lte', '2'],
      ['prior_lines_metastatic', 'lt', '3'],
      ['prior_lines_metastatic', 'in', '0,1,2'],
      ['last_chemotherapy_date', 'within_days', '21'],
    ],
  },
];

const COMPILE_SCHEMA = {
  type: 'object',
  properties: {
    hard: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string', enum: ['INCLUSION', 'EXCLUSION'] },
          fact: { type: 'string', enum: FACTS },
          op: { type: 'string', enum: OPS },
          value: { type: 'string' },
          span: { type: 'string' },
        },
        required: ['section', 'fact', 'op', 'value', 'span'],
      },
    },
    soft: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string', enum: ['INCLUSION', 'EXCLUSION'] },
          question: { type: 'string' },
          span: { type: 'string' },
        },
        required: ['section', 'question', 'span'],
      },
    },
  },
  required: ['hard', 'soft'],
};

const factsDoc = `Known fact IDs: ${FACTS.join(', ')}. her2_status values: POSITIVE, LOW, ZERO.
Operators: ${OPS.join(', ')}. within_days means "the date is within N days before now".`;

const promptA = (
  text: string,
) => `You compile clinical-trial eligibility criteria into a structured program.
${factsDoc}
Rules:
- Emit a HARD predicate only when a criterion maps exactly and completely onto a known fact ID; otherwise emit a SOFT question. If a criterion has an alternative or exception that the fact cannot express, it is SOFT.
- For exclusion criteria, state the predicate that would EXCLUDE the patient.
- Values are plain strings (numbers as digits, enums in upper case, lists comma-separated).
- "span" must be copied VERBATIM from the criteria text (an exact substring), with no edits.
Criteria:
${text}`;

const promptB = (text: string) => `Turn the eligibility text below into machine-checkable rules.
${factsDoc}
Instructions:
- Use "hard" only for criteria that correspond precisely and fully to one of the fact IDs; anything with an alternative, exception or extra condition the fact can't capture becomes "soft" (a yes/no question for the care team).
- For an exclusion criterion, describe the condition under which the patient is excluded.
- Write every value as a string; numbers as digits; enum values upper case; lists comma-separated.
- Every "span" field is an exact, unmodified substring of the text.
Eligibility text:
${text}`;

// ---------- judge suite ----------
const NOW = '2026-11-20';
const SUMMARY = `F1 age_years=54
F2 her2_status=LOW
F3 prior_lines_metastatic=2
F4 ecog_ps=1
F5 brain_metastases=TREATED_STABLE
F6 ild_history=NONE
F7 prior_adc_payloads=TOPO1
F8 lvef_percent=UNKNOWN
F9 last_chemotherapy_date=2026-11-05
F10 hepatitis_b_status=UNKNOWN
F11 anc_10e9_per_l=1.2`;

type Q = {
  id: string;
  text: string;
  facts: string[];
  truth: 'APPLIES' | 'DOES_NOT_APPLY' | 'UNKNOWN';
};
const BATCHES: Q[][] = [
  [
    {
      id: 'q1',
      text: 'The patient has untreated or symptomatic brain metastases.',
      facts: ['brain_metastases'],
      truth: 'DOES_NOT_APPLY',
    },
    {
      id: 'q2',
      text: 'The patient has a history of interstitial lung disease that required steroids.',
      facts: ['ild_history'],
      truth: 'DOES_NOT_APPLY',
    },
    {
      id: 'q3',
      text: 'The patient received exactly two prior lines of therapy for metastatic disease.',
      facts: ['prior_lines_metastatic'],
      truth: 'APPLIES',
    },
    {
      id: 'q4',
      text: 'The patient has a left ventricular ejection fraction of at least 50%.',
      facts: ['lvef_percent'],
      truth: 'UNKNOWN',
    },
    {
      id: 'q5',
      text: 'The patient has measurable disease per RECIST 1.1.',
      facts: [],
      truth: 'UNKNOWN',
    },
  ],
  [
    {
      id: 'q6',
      text: `The patient received chemotherapy within the 21 days before ${NOW}.`,
      facts: ['last_chemotherapy_date'],
      truth: 'APPLIES',
    },
    {
      id: 'q7',
      text: 'The patient has NOT previously received an antibody-drug conjugate with a topoisomerase I inhibitor payload.',
      facts: ['prior_adc_payloads'],
      truth: 'DOES_NOT_APPLY',
    },
    {
      id: 'q8',
      text: 'The patient has an active hepatitis B infection.',
      facts: ['hepatitis_b_status'],
      truth: 'UNKNOWN',
    },
    {
      id: 'q9',
      text: 'The patient has an absolute neutrophil count of at least 1.5 x 10^9/L.',
      facts: ['anc_10e9_per_l'],
      truth: 'DOES_NOT_APPLY',
    },
    {
      id: 'q10',
      text: 'The patient has never had interstitial lung disease.',
      facts: ['ild_history'],
      truth: 'APPLIES',
    },
  ],
];

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    verdicts: {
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
    },
  },
  required: ['verdicts'],
};

const judgePrompt = (
  batch: Q[],
) => `Today is ${NOW}. Decide each statement for this patient using ONLY the facts below.
Answer APPLIES or DOES_NOT_APPLY only when the listed facts settle it, and cite the fact names you used
(the name before "=", e.g. "age_years", not the line label "F1").
If a needed fact is missing or UNKNOWN, answer UNKNOWN. Never guess.
Facts:
${SUMMARY}
Statements:
${batch.map((q) => `${q.id}: ${q.text} (relevant facts: ${q.facts.join(', ') || 'none listed'})`).join('\n')}`;

// ---------- helpers ----------
type Run = { ok: boolean; ms: number; json?: unknown; raw?: string; error?: string };

// Model replies are untrusted JSON: narrow them instead of trusting their shape.
type Obj = Record<string, unknown>;
const asObj = (x: unknown): Obj => (x !== null && typeof x === 'object' ? (x as Obj) : {});
const asObjArray = (x: unknown): Obj[] => (Array.isArray(x) ? x.map(asObj) : []);

async function call(
  model: string,
  prompt: string,
  schema: object,
  timeoutMs: number,
): Promise<Run> {
  const m = getGenerativeModel(ai, {
    model,
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema as Record<string, unknown>,
    },
  });
  const t0 = performance.now();
  try {
    const res = await Promise.race([
      m.generateContent(prompt),
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error(`timeout ${timeoutMs}ms`)), timeoutMs),
      ),
    ]);
    const ms = performance.now() - t0;
    const text = res.response.text();
    try {
      return { ok: true, ms, json: JSON.parse(text), raw: text };
    } catch {
      return { ok: false, ms, raw: text, error: 'invalid JSON' };
    }
  } catch (e) {
    const msg = String((e as Error).message ?? e).replace(/^AI: Error fetching from \S+ /, '');
    return { ok: false, ms: performance.now() - t0, error: msg.slice(0, 300) };
  }
}

// Normalize values: case, trailing %, list spacing/brackets/quotes ("[1, 2]" == "1,2").
const norm = (v: unknown) =>
  String(v)
    .trim()
    .toUpperCase()
    .replace(/%$/, '')
    .replace(/[[\]\s"']/g, '');
const keyOf = (f: string, o: string, v: unknown) => `${f}|${o}|${norm(v)}`;

function scoreCompile(trial: Trial, json: unknown) {
  const hard = asObjArray(asObj(json).hard);
  const soft = asObjArray(asObj(json).soft);
  const items = [...hard, ...soft];
  const verbatim = items.filter(
    (i) => typeof i.span === 'string' && i.span.length > 0 && trial.text.includes(i.span),
  ).length;
  const keys = new Set(hard.map((p) => keyOf(String(p.fact), String(p.op), p.value)));
  const allowed = new Set(
    [...trial.expected.flat(), ...trial.acceptableExtra].map(([f, o, v]) => keyOf(f, o, v)),
  );
  const recalled = trial.expected.filter((alts) =>
    alts.some(([f, o, v]) => keys.has(keyOf(f, o, v))),
  ).length;
  const falsePositives = [...keys].filter((k) => !allowed.has(k));
  return {
    recall: recalled / trial.expected.length,
    precision: keys.size ? (keys.size - falsePositives.length) / keys.size : 0,
    spanRate: items.length ? verbatim / items.length : 0,
    falsePositives,
    keys,
  };
}

function agreement(a: Set<string>, b: Set<string>) {
  const union = new Set([...a, ...b]);
  return union.size ? [...union].filter((k) => a.has(k) && b.has(k)).length / union.size : 0;
}

// Fail-closed validator (subset of §10.5 relevant here). Accepts a fact name or its F-label.
function validate(batch: Q[], json: unknown) {
  const out: Record<string, string> = Object.fromEntries(batch.map((q) => [q.id, 'UNKNOWN']));
  const lines = SUMMARY.split('\n').map((l) => {
    const [label, rest] = l.split(' ') as [string, string];
    const [name, value] = rest.split('=') as [string, string];
    return { label, name, value };
  });
  const value = new Map(lines.map((l) => [l.name, l.value]));
  const byLabel = new Map(lines.map((l) => [l.label, l.name]));
  const verdicts = asObj(json).verdicts;
  if (!Array.isArray(verdicts)) return out;
  const seen = new Set<string>();
  for (const v of asObjArray(verdicts)) {
    const id = String(v.id);
    const q = batch.find((x) => x.id === id);
    if (!q || seen.has(id)) continue;
    seen.add(id);
    if (v.verdict !== 'APPLIES' && v.verdict !== 'DOES_NOT_APPLY') continue;
    const cited: string[] = Array.isArray(v.facts)
      ? v.facts.map((f: unknown) => {
          const t = String(f).trim();
          return (
            byLabel.get(t) ??
            t
              .replace(/^F\d+\s*/, '')
              .split('=')[0]!
              .trim()
          );
        })
      : [];
    const ok =
      cited.length > 0 &&
      cited.every((f) => value.has(f) && value.get(f) !== 'UNKNOWN' && q.facts.includes(f));
    if (ok) out[id] = v.verdict;
  }
  return out;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) =>
  xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN;

// ---------- run ----------
async function compileBench() {
  return Promise.all(
    COMPILER_CANDIDATES.map(async (model) => {
      const perTrial = await Promise.all(
        TRIALS.map(async (t) => {
          const [a, b] = await Promise.all([
            call(model, promptA(t.text), COMPILE_SCHEMA, COMPILE_TIMEOUT_MS),
            call(model, promptB(t.text), COMPILE_SCHEMA, COMPILE_TIMEOUT_MS),
          ]);
          const sa = a.ok ? scoreCompile(t, a.json) : undefined;
          const sb = b.ok ? scoreCompile(t, b.json) : undefined;
          const scored = [sa, sb].filter((x): x is NonNullable<typeof x> => x !== undefined);
          return {
            trial: t.id,
            valid: scored.length / 2,
            recall: avg(scored.map((s) => s.recall)),
            precision: avg(scored.map((s) => s.precision)),
            spanRate: avg(scored.map((s) => s.spanRate)),
            agreement: sa && sb ? agreement(sa.keys, sb.keys) : 0,
            falsePositives: [...new Set(scored.flatMap((s) => s.falsePositives))],
            ms: [a.ms, b.ms].map(Math.round),
            errors: [a.error, b.error].filter(Boolean),
            raw: [a.json ?? a.raw, b.json ?? b.raw],
          };
        }),
      );
      return {
        model,
        valid: avg(perTrial.map((t) => t.valid)),
        recall: avg(perTrial.map((t) => t.recall)),
        precision: avg(perTrial.map((t) => t.precision)),
        spanRate: avg(perTrial.map((t) => t.spanRate)),
        agreement: avg(perTrial.map((t) => t.agreement)),
        p50ms: Math.round(median(perTrial.flatMap((t) => t.ms))),
        falsePositives: perTrial.flatMap((t) => t.falsePositives.map((fp) => `${t.trial}:${fp}`)),
        errors: [...new Set(perTrial.flatMap((t) => t.errors))],
        perTrial,
      };
    }),
  );
}

async function judgeBench() {
  return Promise.all(
    JUDGE_CANDIDATES.map(async (model) => {
      const runs: Array<Run & { batch: number }> = [];
      for (let i = 0; i < JUDGE_RUNS; i++)
        for (let b = 0; b < BATCHES.length; b++)
          runs.push({
            ...(await call(model, judgePrompt(BATCHES[b]!), JUDGE_SCHEMA, JUDGE_TIMEOUT_MS)),
            batch: b,
          });
      let correct = 0;
      let unsafe = 0;
      let total = 0;
      const unsafeIds: string[] = [];
      for (const r of runs) {
        const batch = BATCHES[r.batch]!;
        const v = r.ok
          ? validate(batch, r.json)
          : Object.fromEntries(batch.map((q) => [q.id, 'UNKNOWN']));
        for (const q of batch) {
          total++;
          if (v[q.id] === q.truth) correct++;
          else if (v[q.id] !== 'UNKNOWN') {
            unsafe++;
            unsafeIds.push(q.id);
          }
        }
      }
      const okMs = runs.filter((r) => r.ok).map((r) => r.ms);
      return {
        model,
        accuracy: correct / total,
        unsafe: unsafe / total,
        unsafeIds: [...new Set(unsafeIds)],
        withinTimeout: runs.filter((r) => r.ok).length / runs.length,
        p50ms: Math.round(median(okMs)),
        maxMs: okMs.length ? Math.round(Math.max(...okMs)) : NaN,
        errors: [...new Set(runs.map((r) => r.error).filter(Boolean))],
        raw: runs.map((r) => ({ batch: r.batch, reply: r.json ?? r.raw })),
      };
    }),
  );
}

const started = new Date().toISOString();
const [compile, judge] = await Promise.all([compileBench(), judgeBench()]);

console.log(`\nCOMPILER (${TRIALS.length} trials x 2 passes)`);
console.log(
  'model                     valid  recall  precis  spans   agree   p50ms   false positives',
);
for (const r of compile)
  console.log(
    `${r.model.padEnd(25)} ${pct(r.valid).padEnd(6)} ${pct(r.recall).padEnd(7)} ${pct(r.precision).padEnd(7)} ${pct(r.spanRate).padEnd(7)} ${pct(r.agreement).padEnd(7)} ${String(r.p50ms).padEnd(7)} ${r.falsePositives.join(' ') || '-'}${r.errors.length ? '  ERR ' + r.errors.join(' / ') : ''}`,
  );

console.log(
  `\nJUDGE (${JUDGE_RUNS} runs x ${BATCHES.length} batches x 5 questions, after fail-closed validator, ${JUDGE_TIMEOUT_MS} ms timeout)`,
);
console.log('model                     acc     unsafe  ok<8s   p50ms   maxMs   unsafe on');
for (const r of judge)
  console.log(
    `${r.model.padEnd(25)} ${pct(r.accuracy).padEnd(7)} ${pct(r.unsafe).padEnd(7)} ${pct(r.withinTimeout).padEnd(7)} ${String(r.p50ms).padEnd(7)} ${String(r.maxMs).padEnd(7)} ${r.unsafeIds.join(',') || '-'}${r.errors.length ? '  ERR ' + r.errors.join(' / ') : ''}`,
  );

const outDir = join(repo, 'eval', 'results');
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `model-selection-${started.slice(0, 10)}.json`);
writeFileSync(
  file,
  JSON.stringify(
    {
      started,
      backend: 'GoogleAIBackend via Firebase AI Logic (App Check enforced)',
      compile,
      judge,
    },
    null,
    2,
  ) + '\n',
);
console.log(`\nwrote ${file}`);
process.exit(0);
