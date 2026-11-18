// Synthetic console data (NCT99… IDs, not real studies) for UI tests and the dev preview page.
// No Firebase and no test framework here, so both can import it.
import type { CompilerPageDeps } from '../ui/CompilerPage';
import type { CompilerSettings, Outcome } from '../compile/worker';
import type { ReviewDecision, ReviewDetail, ReviewPort, ReviewResult } from '../review/types';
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
