// Synthetic console data (NCT99… IDs, not real studies) for UI tests and the dev preview page.
// No Firebase and no test framework here, so both can import it.
import type { CompilerPageDeps } from '../ui/CompilerPage';
import type { DriftOutcome } from '../compile/drift';
import type { CompilerSettings, Outcome } from '../compile/worker';
import { driftReportFrom, type DriftReport } from '../drift/report';
import type {
  ProblemReportSummary,
  ReportAction,
  ReportsPort,
  ReviewDecision,
  ReviewDetail,
  ReviewPort,
  ReviewResult,
} from '../review/types';
import type { AppDeps } from '../ui/App';
import type { DriftPageDeps } from '../ui/DriftPage';
import type { UsagePort } from '../ui/UsagePage';
import { summarizeImpact, summarizeTelemetry } from '../usage/summary';
import type { CriteriaProgram1 } from '@inclusion/trials';

const PROGRAM = {
  nctId: 'NCT99100001',
  schemaVersion: 'facts-onc-1',
  programVersion: 'criteria-program-1',
  compilerVersion: '2026.11.1',
  sourceHash: `sha256:${'a'.repeat(64)}`,
  scope: ['BREAST'],
  phase: ['PHASE3'],
  title:
    'Synthetic ADC Study in HER2-low Metastatic Breast Cancer, with a deliberately long title that has to wrap',
  plainSummary:
    'This study tests a new drug for breast cancer that has spread. It is compared with a usual drug.',
  sites: [],
  hard: [
    {
      id: 'h1',
      kind: 'INCLUSION',
      key: true,
      span: 'Age >= 18 years',
      op: 'gte',
      fact: 'age_years',
      value: 21,
    },
    {
      id: 'h2',
      kind: 'EXCLUSION',
      key: true,
      span: 'Active or untreated brain metastases',
      op: 'in',
      fact: 'brain_mets_status',
      value: ['ACTIVE'],
    },
  ],
  soft: [
    {
      id: 's1',
      kind: 'INCLUSION',
      key: true,
      span: 'HER2-low (IHC 1+ or IHC 2+/ISH-negative)',
      question: 'The patient has HER2-low breast cancer.',
      plainQuestion: 'Is your breast cancer HER2-low?',
      facts: ['her2_status'],
      qhash: `sha256:${'b'.repeat(64)}`,
    },
  ],
  burden: [{ item: 'RANDOMIZED', value: 'YES', span: 'Allocation: RANDOMIZED' }],
  review: { status: 'NEEDS_REVIEW' },
} as unknown as CriteriaProgram1;

export const SAMPLE_DETAIL: ReviewDetail = {
  nctId: 'NCT99100001',
  reason: 'GATES',
  failures: [
    { gate: 'G2', code: 'AGE_MIN_MISMATCH' },
    { gate: 'G3', code: 'SPAN_NOT_VERBATIM', detail: 'h3' },
    { gate: 'G4', code: 'LOW_AGREEMENT', detail: '0.50' },
  ],
  program: PROGRAM,
  doubleCompile: {
    agreement: 0.5,
    threshold: 0.9,
    onlyA: ['h1'],
    onlyB: ['INCLUSION age_years gte 18'],
  },
  registryText:
    'ELIGIBILITY CRITERIA\nInclusion Criteria:\n\n* Age >= 18 years\n* HER2-low (IHC 1+ or IHC 2+/ISH-negative)\n\nExclusion Criteria:\n\n* Active or untreated brain metastases\n\nAGE AND SEX\nMinimum age: 18 Years\nMaximum age: none stated\nSex: ALL\n\nSTUDY DESIGN\nPhase: PHASE3\nAllocation: RANDOMIZED',
};

/** An in-memory review queue: answers with `result`, recording every decision. */
export function sampleReview(result?: ReviewResult) {
  const decisions: ReviewDecision[] = [];
  const port: ReviewPort = {
    listOpen: async () => [
      {
        nctId: 'NCT99100001',
        title: PROGRAM.title,
        reason: 'GATES',
        failures: SAMPLE_DETAIL.failures,
        createdAt: 1,
      },
      {
        nctId: 'NCT99100002',
        title: 'Synthetic EGFR NSCLC combination study',
        reason: 'AUDIT_SAMPLE',
        failures: [],
        createdAt: 2,
      },
    ],
    get: async (id) =>
      id === 'NCT99100001'
        ? SAMPLE_DETAIL
        : { ...SAMPLE_DETAIL, nctId: id, reason: 'AUDIT_SAMPLE', failures: [] },
    decide: async (d) => {
      decisions.push(d);
      if (result !== undefined) return result;
      if (d.action === 'REJECT') return { outcome: 'REJECTED', failures: [], warnings: [] };
      const warnings = [{ gate: 'G2', code: 'AGE_MIN_MISMATCH' }];
      return d.overrideWarnings
        ? { outcome: 'PUBLISH', failures: [], warnings }
        : { outcome: 'NEEDS_OVERRIDE', failures: [], warnings };
    },
  };
  return { port, decisions };
}

export const SAMPLE_SETTINGS: CompilerSettings = {
  model: 'gemini-4-argon',
  version: '2026.11.1',
  rpm: 10,
  concurrency: 5,
  doubleCompile: true,
};

export function sampleCompiler(over: Partial<CompilerPageDeps> = {}): CompilerPageDeps {
  return {
    loadStats: async () => ({
      queued: 1142,
      candidates: 3,
      reviewQueue: 1,
      trials: 0,
      lastIngest: { runId: 'r', complete: true, seen: 1142, enqueued: 1142 },
    }),
    loadSettings: async () => SAMPLE_SETTINGS,
    runIngest: async () => ({ enqueued: 4 }),
    revalidate: async () => ({ PUBLISH: 7, REVIEW: 2, STALE: 1 }),
    buildBundle: async () => ({ version: 3, trials: 7, gzipBytes: 204_800 }),
    compile: async (_s, _signal, onOutcome: (o: Outcome) => void) => {
      onOutcome({
        kind: 'COMPILED',
        nctId: 'NCT99100001',
        hard: 5,
        soft: 2,
        issues: 1,
        agreement: 0.8,
      });
      onOutcome({ kind: 'FAILED', nctId: 'NCT99100002', code: 'TIMEOUT' });
      onOutcome({ kind: 'SKIPPED', nctId: 'NCT99100003' });
    },
    ...over,
  };
}

// ---------- problem reports (OPS-02) ----------

export const SAMPLE_REPORTS: readonly ProblemReportSummary[] = [
  {
    id: 'r1',
    nctId: 'NCT99100001',
    category: 'RULE',
    comment: 'The listing says adults 18 and over, the rule says 21.',
    createdAt: Date.UTC(2026, 10, 17, 9, 30),
    status: 'OPEN',
  },
  {
    id: 'r2',
    nctId: 'NCT99100009',
    category: 'SITE',
    createdAt: Date.UTC(2026, 10, 16, 15, 0),
    status: 'OPEN',
  },
];

/** An in-memory report list: r1's trial is published, r2's is not. */
export function sampleReports() {
  const decisions: { id: string; action: ReportAction; note?: string }[] = [];
  const port: ReportsPort = {
    listOpen: async () => SAMPLE_REPORTS,
    get: async (id) => {
      const r = SAMPLE_REPORTS.find((x) => x.id === id);
      if (r === undefined) return undefined;
      return {
        ...r,
        ...(r.id === 'r1' ? { program: PROGRAM } : {}),
        registryText: SAMPLE_DETAIL.registryText,
      };
    },
    decide: async (d) => {
      decisions.push(d);
    },
  };
  return { port, decisions };
}

// ---------- usage (PRV-13, ECO-04) ----------

export const SAMPLE_TELEMETRY = [
  {
    day: '2026-11-17',
    n: 12,
    web: {
      judge: {
        ON_DEVICE: { none: { lt1000: 7, lt4000: 2 } },
        RULES_ONLY: { timeout: { ge8000: 1 }, unavailable: { lt250: 2 } },
      },
      availability: { available: 9, unavailable: 3 },
    },
  },
  {
    day: '2026-11-18',
    n: 3,
    android: {
      snap: { ON_DEVICE: { none: { lt4000: 2 }, busy: { lt8000: 1 } } },
      availability: { downloadable: 3 },
    },
  },
];

export function sampleUsage(): UsagePort {
  return {
    telemetry: async () => summarizeTelemetry(SAMPLE_TELEMETRY),
    impact: async () =>
      summarizeImpact(
        {
          screening_run: 41,
          brief_shared: 6,
          contact_tap: 3,
          demo: { screening_run: 120 },
          updatedOn: '2026-11-18',
        },
        [{ day: '2026-11-18', screening_run: 5, brief_shared: 1 }],
      ),
  };
}

// ---------- drift (OPS-07) ----------

export const SAMPLE_DRIFT: readonly DriftReport[] = [
  driftReportFrom({
    day: '2026-11-18',
    sampled: 3,
    checked: 2,
    drifted: 1,
    stale: 1,
    agreementSum: 1.5,
    items: {
      NCT99100001: {
        nctId: 'NCT99100001',
        agreement: 0.5,
        drifted: true,
        changeCount: 1,
        changes: [
          {
            criterionId: 'h1',
            kind: 'CHANGED',
            rule: 'HARD',
            before: 'Age >= 18 years',
            after: 'Age >= 18 years',
          },
        ],
      },
      NCT99100002: {
        nctId: 'NCT99100002',
        agreement: 1,
        drifted: false,
        changeCount: 0,
        changes: [],
      },
      NCT99100003: { nctId: 'NCT99100003', stale: true },
    },
  }),
].filter((r): r is DriftReport => r !== undefined);

export function sampleDrift(admin: boolean, enabled = true, waiting = 2): DriftPageDeps {
  return {
    enabled: async () => enabled,
    reports: async () => SAMPLE_DRIFT,
    waiting: async () => waiting,
    ...(admin
      ? {
          admin: {
            sample: async () => ({ sampled: 3 }),
            recompile: async (_signal: AbortSignal, onOutcome: (o: DriftOutcome) => void) => {
              onOutcome({ kind: 'RECOMPILED', nctId: 'NCT99100001' });
              onOutcome({ kind: 'SKIPPED', nctId: 'NCT99100002' });
            },
          },
        }
      : {}),
  };
}

/** The console's other ports, with synthetic data (for tests and the dev preview). */
export function sampleExtras(): Pick<AppDeps, 'reports' | 'usage' | 'drift'> {
  const reports = sampleReports().port;
  const usage = sampleUsage();
  return { reports: () => reports, usage: () => usage, drift: (_uid, admin) => sampleDrift(admin) };
}
