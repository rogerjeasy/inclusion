// Publishing: one result file per run (results/<date>-<backend>.json), the Model Report Card
// (results/report-card.json, contract C6) and the generated section of RESULTS.md. Pure functions;
// the CLI does the file I/O. A number is published only when it was measured in full: an
// incomplete, capped, dry or fake run never reaches the report card.
import type { E1Result } from './e1';
import type { E2Result, Reader } from './e2';
import type { E3Result } from './e3';
import type { E4Result } from './e4';
import type { BackendId, CallCounts } from './model';

// ---------- run results ----------

export const RUN_FORMAT = 'inclusion-eval-run-1';

export interface NotMeasured {
  readonly notMeasured: string;
}

export interface RunResult {
  readonly format: typeof RUN_FORMAT;
  readonly backend: BackendId;
  readonly model: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly calls: CallCounts & { readonly total: number; readonly capped: number };
  readonly e1?: E1Result | NotMeasured;
  readonly e2?: E2Result;
  readonly e3?: E3Result;
  readonly e4?: E4Result;
}

export const isMeasured = <T extends object>(x: T | NotMeasured | undefined): x is T =>
  x !== undefined && !('notMeasured' in x);

// ---------- Model Report Card (contract C6) ----------

export const CARD_BACKENDS = [
  'gemini-nano-web',
  'gemini-nano-android',
  'apple-foundation-models',
  'cloud-judge',
  'rules-only',
] as const;
export type CardBackend = (typeof CARD_BACKENDS)[number];

export interface ReportCardRow {
  readonly backend: CardBackend;
  readonly model: string;
  readonly status: 'measured' | 'not-measured';
  /** null whenever status is not-measured: no number is ever invented. */
  readonly agreement: number | null;
  readonly unsafeErrorRate: number | null;
  readonly unknownRate: number | null;
  readonly n: number;
  readonly measuredAt: string | null;
  readonly note: string;
}

export interface ReportCard {
  readonly generatedAt: string;
  readonly benchmark: string;
  readonly benchmarkSize: number;
  readonly rows: readonly ReportCardRow[];
}

const DEFAULT_ROWS: Readonly<Record<CardBackend, { model: string; note: string }>> = {
  'gemini-nano-web': {
    model: 'Gemini Nano (Chrome built-in AI)',
    note: 'Not measured yet: run the dev-only on-device runner (apps/web/eval-runner.html) in Chrome with Gemini Nano, then import its file.',
  },
  'gemini-nano-android': {
    model: 'Gemini Nano (Android AICore)',
    note: 'Not measured yet: needs an Android run that writes an inclusion-device-run-1 file.',
  },
  'apple-foundation-models': {
    model: 'Apple Foundation Models (on-device)',
    note: "Not measured yet: needs a run of the iOS app's judge on Apple's on-device model (DeviceRunE3 in apps/ios/InclusionInfra) that writes an inclusion-device-run-1 file.",
  },
  'cloud-judge': {
    model: 'gemini-3.5-flash-lite (Firebase AI Logic)',
    note: 'Not measured yet: needs a cloud run through Firebase AI Logic; paid calls are blocked while the AI Studio spend cap is reached.',
  },
  'rules-only': {
    model: 'none (no model)',
    note: 'Not measured yet.',
  },
};

function notMeasuredRow(backend: CardBackend): ReportCardRow {
  const d = DEFAULT_ROWS[backend];
  return {
    backend,
    model: d.model,
    status: 'not-measured',
    agreement: null,
    unsafeErrorRate: null,
    unknownRate: null,
    n: 0,
    measuredAt: null,
    note: d.note,
  };
}

/** Why an E3 result may not be published, or null when it may. */
export function publishBlocker(backend: BackendId, e3: E3Result): string | null {
  if (backend === 'fake') return 'fake backend results are never published';
  const m = e3.metrics;
  if (!m.complete) return `only ${m.measured} of ${m.n} questions were measured`;
  if (backend !== 'rules-only' && m.modelErrors > 0.1 * m.n)
    return `${m.modelErrors} of ${m.n} questions hit a model error (quota, timeout, busy)`;
  return null;
}

/** Says so when a row was not measured on the platform its backend names. */
function whereMeasured(backend: CardBackend, model: string): string {
  return backend === 'apple-foundation-models' && /\bmacOS\b/.test(model)
    ? " Measured on a Mac: the iOS app's own judge and audit code on Apple's on-device model (Foundation Models), not on an iPhone."
    : '';
}

/** The report-card row for a published E3 result. */
export function measuredRow(
  backend: CardBackend,
  model: string,
  e3: E3Result,
  measuredAt: string,
): ReportCardRow {
  const m = e3.metrics;
  const note =
    backend === 'rules-only'
      ? 'No model: the rules settler answers the questions it can (ECOG, labs, age), every other soft question stays "not yet checked". This is the floor a model must beat while keeping unsafe errors at or under 5%.'
      : `After the fail-closed validator. Unsafe means a criterion shown as met when it is not, or not known (95% interval ${pctRange(m.unsafeCi)}). Wrong exclusions: ${pct(m.wrongExclusionRate)}.${whereMeasured(backend, model)}`;
  return {
    backend,
    model,
    status: 'measured',
    agreement: m.agreement,
    unsafeErrorRate: m.unsafeErrorRate,
    unknownRate: m.unknownRate,
    n: m.measured,
    measuredAt,
    note,
  };
}

/** Replaces one backend's row (or none) and fills every missing backend as not measured. */
export function updateReportCard(
  card: ReportCard | null,
  update: { readonly row: ReportCardRow; readonly benchmark: string; readonly size: number } | null,
  generatedAt: string,
  fallback: { readonly benchmark: string; readonly size: number },
): ReportCard {
  const benchmark = update?.benchmark ?? card?.benchmark ?? fallback.benchmark;
  // Rows measured on another benchmark version no longer describe this card: they are dropped.
  const sameBenchmark = card?.benchmark === benchmark;
  const rows = CARD_BACKENDS.map((b) => {
    if (update?.row.backend === b) return update.row;
    const kept = sameBenchmark ? card?.rows.find((r) => r.backend === b) : undefined;
    return kept ?? notMeasuredRow(b);
  });
  return {
    generatedAt,
    benchmark,
    benchmarkSize:
      update?.size ?? (sameBenchmark ? card?.benchmarkSize : undefined) ?? fallback.size,
    rows,
  };
}

// ---------- RESULTS.md ----------

export const SECTION_BEGIN =
  '<!-- harness:begin (generated by scripts/run-eval.ts; edits here are overwritten) -->';
export const SECTION_END = '<!-- harness:end -->';

export function pct(x: number | null | undefined): string {
  return x === null || x === undefined ? '-' : `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
}

function pctRange(r: readonly [number, number] | null): string {
  return r === null ? '-' : `${pct(r[0])}-${pct(r[1])}`;
}

const day = (iso: string | null): string => (iso === null ? '-' : iso.slice(0, 10));
const cell = (s: string): string => s.replace(/\|/g, '\\|');

function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  return [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n');
}

export interface BenchmarkSizes {
  readonly e1: { readonly id: string; readonly trials: number; readonly criteria: number };
  readonly e2: { readonly id: string; readonly notes: number; readonly facts: number };
  readonly e3: { readonly id: string; readonly patients: number; readonly questions: number };
  readonly e4: { readonly id: string; readonly patients: number; readonly trials: number };
}

const READERS: readonly Reader[] = ['rules', 'model', 'combined'];

/** The generated section: every benchmark, the latest result per backend, and what is missing. */
export function renderSection(
  sizes: BenchmarkSizes,
  card: ReportCard,
  latest: readonly RunResult[],
): string {
  const out: string[] = [];
  out.push(
    '## E1-E4 evaluation',
    '',
    'Synthetic data only: every patient, note and registry record below is made up and labelled by hand (`benchmarks/README.md` explains the labels). E3 runs the app\'s own pipeline: the rules settler first, then the judge with the app\'s prompt and fail-closed validator, then the on-device audit of every definite on-device answer (`apps/web/src/domain/engine/audit.ts`), so the numbers are what a patient would see. "Not measured yet" means exactly that: no number is filled in until a full run produces it.',
    '',
    table(
      ['Benchmark', 'Size', 'Question it answers'],
      [
        [
          `E1 \`${sizes.e1.id}\``,
          `${sizes.e1.trials} records, ${sizes.e1.criteria} criteria`,
          'Does the compiler turn eligibility text into the right rules, without rules that wrongly rule people out?',
        ],
        [
          `E2 \`${sizes.e2.id}\``,
          `${sizes.e2.notes} notes, ${sizes.e2.facts} facts`,
          'Does the Pathology Lens read the right facts from reports, and leave unknowns unknown?',
        ],
        [
          `E3 \`${sizes.e3.id}\``,
          `${sizes.e3.patients} patients, ${sizes.e3.questions} questions`,
          'Does the judge answer criteria correctly, and never falsely reassure?',
        ],
        [
          `E4 \`${sizes.e4.id}\``,
          `${sizes.e4.patients} patients x ${sizes.e4.trials} trials`,
          'Does the whole screening put each trial in the right group and rank them right?',
        ],
      ],
    ),
  );

  // E3: the report card itself.
  out.push(
    '',
    `### E3 criterion judging (Model Report Card, \`${card.benchmark}\`, ${card.benchmarkSize} questions)`,
    '',
    'Agreement: the validated verdict equals the label. Unsafe: a criterion shown as met when the label says it is not met or not known (false reassurance; target <= 5%). Unknown: answers left open.',
    '',
    table(
      ['Backend', 'Model', 'Agreement', 'Unsafe', 'Unknown', 'n', 'Measured', 'Note'],
      card.rows.map((r) =>
        r.status === 'measured'
          ? [
              r.backend,
              r.model,
              pct(r.agreement),
              pct(r.unsafeErrorRate),
              pct(r.unknownRate),
              String(r.n),
              day(r.measuredAt),
              r.note,
            ]
          : [r.backend, r.model, 'Not measured yet', '-', '-', '-', '-', r.note],
      ),
    ),
  );
  const e3Runs = latest.filter((r) => r.e3 !== undefined && r.backend !== 'rules-only');
  for (const r of e3Runs) {
    const m = (r.e3 as E3Result).metrics;
    out.push(
      '',
      `${r.backend}: before the validator the model agreed on ${pct(m.rawAgreement)} with ${pct(m.rawUnsafeRate)} unsafe; the validator and the on-device audit turned ${m.caughtByValidator} unsafe answers into Unknown${m.caughtByAudit === undefined ? '' : ` (${m.caughtByAudit} of them by the audit)`}.${m.settled === undefined ? '' : ` Rules settled ${m.settled} questions; the audit checked ${m.audited} device answers and did not confirm ${m.auditDropped}.`} Wrong exclusions ${pct(m.wrongExclusionRate)}; model errors ${m.modelErrors}.`,
    );
  }

  // E2
  out.push(
    '',
    `### E2 fact extraction (\`${sizes.e2.id}\`)`,
    '',
    'Exact: one value, the right one (target >= 90%). Flagged: the right value plus another, shown to the patient as a contradiction (safe, not exact). Missed: left unknown. Wrong: a wrong value. Unknown kept: facts that must stay unknown and did. Spurious: a fact the note does not state.',
    '',
  );
  // The rules are deterministic: they are shown once, from the rules-only run.
  const hasRulesRun = latest.some((r) => r.backend === 'rules-only' && r.e2 !== undefined);
  const e2Rows = latest.flatMap((r) =>
    r.e2 === undefined
      ? []
      : READERS.filter((x) => x !== 'rules' || r.backend === 'rules-only' || !hasRulesRun).flatMap(
          (reader) => {
            const x = r.e2?.readers[reader];
            if (!x) return [];
            const m = x.metrics;
            return [
              [
                r.backend,
                reader,
                String(m.facts),
                pct(m.accuracy),
                String(m.flagged),
                String(m.missed),
                String(m.wrong),
                pct(m.correctUnknownRate),
                String(m.spurious),
                pct(m.quoteGrounding),
                day(r.finishedAt),
              ],
            ];
          },
        ),
  );
  out.push(
    e2Rows.length > 0
      ? table(
          [
            'Backend',
            'Reader',
            'Facts',
            'Exact',
            'Flagged',
            'Missed',
            'Wrong',
            'Unknown kept',
            'Spurious',
            'Quotes verbatim',
            'Measured',
          ],
          e2Rows,
        )
      : 'Not measured yet.',
    '',
    'The lens model reads notes on the device only, so its rows come from an on-device run (or, for synthetic notes only, a cloud proxy run). Until one exists only the rules are measured.',
  );

  // E4
  out.push(
    '',
    `### E4 end to end (\`${sizes.e4.id}\`)`,
    '',
    'Unsafe: shown as a Possible match when labelled Needs a conversation or Not a match. Lost: shown as Not a match when labelled otherwise. Over-inclusive and under-confident trials are shown as Needs a conversation (safe: the study team decides).',
    '',
  );
  const e4Rows = latest.flatMap((r) => {
    if (r.e4 === undefined) return [];
    const m = r.e4.metrics;
    return [
      [
        r.backend,
        String(m.pairs),
        pct(m.groupAgreement),
        String(m.unsafe),
        String(m.lost),
        String(m.overInclusive),
        String(m.underConfident),
        `${m.exactOrder}/${m.measured}`,
        m.meanNdcg10 === null ? '-' : m.meanNdcg10.toFixed(3),
        pct(m.rankedPrecision),
        pct(m.rankedRecall),
        day(r.finishedAt),
      ],
    ];
  });
  out.push(
    e4Rows.length > 0
      ? table(
          [
            'Backend',
            'Patient-trial pairs',
            'Group agreement',
            'Unsafe',
            'Lost',
            'Over-inclusive',
            'Under-confident',
            'Exact order',
            'NDCG@10',
            'Ranked precision',
            'Ranked recall',
            'Measured',
          ],
          e4Rows,
        )
      : 'Not measured yet.',
  );

  // E1
  out.push('', `### E1 compiler (\`${sizes.e1.id}\`)`, '');
  const e1Rows = latest.flatMap((r) => {
    if (!isMeasured(r.e1)) return [];
    const m = r.e1.metrics;
    return [
      [
        r.backend,
        r.model,
        pct(m.validRate),
        pct(m.hardRecall),
        pct(m.hardPrecision),
        pct(m.spanGrounding),
        pct(m.softCoverage),
        pct(m.trapHandling),
        pct(m.omitted),
        pct(m.doubleCompileAgreement),
        day(r.finishedAt),
      ],
    ];
  });
  out.push(
    e1Rows.length > 0
      ? table(
          [
            'Backend',
            'Model',
            'Valid',
            'Recall',
            'Precision',
            'Spans (G3)',
            'Questions',
            'Traps avoided',
            'Admin left out',
            'Agreement (G4)',
            'Measured',
          ],
          e1Rows,
        )
      : 'Not measured yet: the compiler is a cloud model, and no cloud run has been made on this benchmark (paid calls are blocked while the AI Studio spend cap is reached). The labels and the scorer are tested with scripted compilers (`harness/e1.test.ts`).',
  );
  return out.join('\n');
}

/** Replaces the generated section of RESULTS.md, or appends it the first time. */
export function spliceSection(markdown: string, section: string): string {
  const block = `${SECTION_BEGIN}\n\n${section}\n\n${SECTION_END}`;
  const start = markdown.indexOf(SECTION_BEGIN);
  const end = markdown.indexOf(SECTION_END);
  if (start >= 0 && end > start)
    return markdown.slice(0, start) + block + markdown.slice(end + SECTION_END.length);
  return `${markdown.trimEnd()}\n\n${block}\n`;
}
