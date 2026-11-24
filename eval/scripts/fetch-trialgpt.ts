// Downloads the TrialGPT criterion-level annotations (NIH/NCBI, public domain) into the git-ignored
// eval/data/trialgpt/ folder, for scripts/run-trialgpt.ts:
//   pnpm --filter @inclusion/eval exec tsx scripts/fetch-trialgpt.ts [--update-lock]
// The annotations are not in the TrialGPT GitHub repository's dataset folder (that holds the
// cohorts and retrieved trials); they are the Hugging Face dataset ncbi/TrialGPT-Criterion-Annotations,
// read here as JSON rows through the Hugging Face datasets server, so no Parquet reader is needed.
// The file is written in a canonical form (one row per line, fixed key order, by annotation_id),
// and its SHA-256 must match benchmarks/trialgpt-source.json, so every run scores the same data.
// The downloaded text is data only: nothing in it is executed, and the parser validates every row.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const LOCK = join(here, '..', 'benchmarks', 'trialgpt-source.json');
const OUT_DIR = join(here, '..', 'data', 'trialgpt');
const OUT = join(OUT_DIR, 'annotations.jsonl');
const DATASET = 'ncbi/TrialGPT-Criterion-Annotations';
const ROWS_URL = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(DATASET)}&config=default&split=train`;
const INFO_URL = `https://huggingface.co/api/datasets/${DATASET}`;
const PAGE = 100;
const FIELDS = [
  'annotation_id',
  'patient_id',
  'note',
  'trial_id',
  'trial_title',
  'criterion_type',
  'criterion_text',
  'gpt4_explanation',
  'explanation_correctness',
  'gpt4_sentences',
  'expert_sentences',
  'gpt4_eligibility',
  'expert_eligibility',
  'training',
] as const;

interface Lock {
  readonly dataset: string;
  readonly revision: string;
  readonly rows: number;
  readonly sha256: string;
}

const getJson = async (url: string): Promise<unknown> => {
  const r = await fetch(url, { headers: { 'User-Agent': 'inclusion-eval' } });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r.json();
};

const lock = JSON.parse(readFileSync(LOCK, 'utf8')) as Lock;
const info = (await getJson(INFO_URL)) as { sha?: string };
if (info.sha !== lock.revision)
  console.log(
    `warning: the dataset is now at revision ${info.sha ?? '?'}, the lock names ${lock.revision}`,
  );

const rows: Record<string, unknown>[] = [];
for (let offset = 0; ; offset += PAGE) {
  const page = (await getJson(`${ROWS_URL}&offset=${offset}&length=${PAGE}`)) as {
    rows?: { row?: Record<string, unknown> }[];
    num_rows_total?: number;
  };
  const batch = (page.rows ?? []).map((r) => r.row ?? {});
  rows.push(...batch);
  if (batch.length === 0 || rows.length >= (page.num_rows_total ?? 0)) break;
}
rows.sort((a, b) => Number(a.annotation_id) - Number(b.annotation_id));
const text = rows
  .map((r) => JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, r[f] ?? null]))))
  .join('\n')
  .concat('\n');
const sha256 = createHash('sha256').update(text).digest('hex');

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, text);
console.log(`${rows.length} rows -> ${OUT} (sha256 ${sha256})`);

if (process.argv.includes('--update-lock')) {
  const next: Lock = { ...lock, revision: info.sha ?? lock.revision, rows: rows.length, sha256 };
  writeFileSync(LOCK, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`lock updated: ${LOCK}`);
} else if (sha256 !== lock.sha256 || rows.length !== lock.rows) {
  console.log(
    `MISMATCH: the lock expects ${lock.rows} rows with sha256 ${lock.sha256}. Results would not be comparable; check the dataset before running.`,
  );
  process.exit(1);
}
