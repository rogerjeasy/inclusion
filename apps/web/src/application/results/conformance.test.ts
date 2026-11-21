// Results Before the Call: the shared vectors (packages/conformance/results/results.json) that keep
// the diff, trend, door-change, narrative-reading and report-term logic identical on web, Android and
// iOS. The web code is the source of truth; this test fails when the shared file drifts.
// Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/results/conformance.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFixture, loadPersona } from '@inclusion/conformance';
import {
  diffResults,
  resultDoorChanges,
  trendOf,
  type CriteriaProgram,
  type Facts,
  type HeldResults,
  type LabValue,
  type NarrativeReport,
} from '../../domain';
import { readNarrativeRules, validateNarrative } from '../../records/results';
import { REPORT_PATTERNS, REPORT_TERMS, reportSegments } from './reportTerms';

const FILE = join(import.meta.dirname, '../../../../../packages/conformance/results/results.json');

const lab = (
  code: string,
  value: number,
  date: string,
  extra: Partial<LabValue> = {},
): LabValue => ({
  code,
  value,
  unit: '10*3/uL',
  date,
  ...extra,
});
const rep = (
  kind: NarrativeReport['kind'],
  code: string,
  title: string,
  date: string,
  extra: Partial<NarrativeReport> = {},
): NarrativeReport => ({
  kind,
  code,
  title,
  date,
  text: `${title} text`,
  ...extra,
});

const DIFF_CASES: {
  id: string;
  held: HeldResults;
  incoming: { labs: LabValue[]; reports: NarrativeReport[] };
}[] = [
  {
    id: 'diff-001-new-backfill-duplicates',
    held: {
      labs: [
        lab('anc', 2.1, '2026-10-20', { ref: 'Observation/a' }),
        lab('hemoglobin', 11.4, '2026-10-20'),
      ],
      reports: [
        { kind: 'IMAGING', code: 'ct', title: 'CT chest, abdomen and pelvis', date: '2026-10-16' },
      ],
      refs: ['Observation/held-ref'],
    },
    incoming: {
      labs: [
        lab('anc', 0.9, '2026-11-06', { low: 1.5, high: 8, ref: 'Observation/n1' }),
        lab('anc', 1.8, '2026-11-19', { low: 1.5, high: 8, ref: 'Observation/n2' }),
        lab('anc', 2.1, '2026-10-20'),
        lab('anc', 1.5, '2026-10-01'),
        lab('platelets', 98, '2026-10-01'),
        lab('hemoglobin', 9.6, '2026-11-06', { ref: 'Observation/held-ref' }),
        lab('anc', 1.8, '2026-11-19'),
        lab('hemoglobin', 10.80004, '2026-11-19'),
      ],
      reports: [
        rep('IMAGING', 'ct', 'CT chest, abdomen and pelvis with contrast', '2026-11-19'),
        rep('IMAGING', 'mri', 'MRI brain', '2026-10-01'),
        rep('IMAGING', 'ct', 'CT  Chest, Abdomen and Pelvis', '2026-10-16'),
        rep('PATHOLOGY', 'pathology', 'Surgical pathology', '2025-02-12'),
      ],
    },
  },
  {
    id: 'diff-002-empty-vault',
    held: { labs: [], reports: [], refs: [] },
    incoming: {
      labs: [lab('cea', 3.2, '2026-11-19'), lab('cea', 4.1, '2026-11-06')],
      reports: [],
    },
  },
];

const TREND_CASES: { id: string; code: string; history: LabValue[] }[] = [
  {
    id: 'trend-001-back-in-range',
    code: 'anc',
    history: [
      lab('anc', 2.1, '2026-10-20'),
      lab('anc', 1.8, '2026-11-19', { low: 1.5, high: 8 }),
      lab('anc', 0.9, '2026-11-06', { low: 1.5, high: 8 }),
      lab('platelets', 165, '2026-11-19'),
    ],
  },
  { id: 'trend-002-first', code: 'cea', history: [lab('cea', 4.1, '2026-11-06', { high: 3 })] },
  {
    id: 'trend-003-same-date-last-wins',
    code: 'platelets',
    history: [
      lab('platelets', 120, '2026-11-01'),
      lab('platelets', 130, '2026-11-01'),
      lab('platelets', 130, '2026-11-08'),
    ],
  },
  {
    id: 'trend-004-out-of-range',
    code: 'hemoglobin',
    history: [
      lab('hemoglobin', 12.5, '2026-09-01', { low: 12, high: 16 }),
      lab('hemoglobin', 9.6, '2026-11-06', { low: 12, high: 16 }),
    ],
  },
  { id: 'trend-005-empty', code: 'anc', history: [] },
];

const ALL_TRIALS = [
  'NCT99000001.json',
  'NCT99000002.json',
  'NCT99000003.json',
  'NCT99000004.json',
  'NCT99000005.json',
  'NCT99000006.json',
  'NCT99000007.json',
  'NCT99000008.json',
  'NCT99000009.json',
  'NCT99000100.json',
];

const DOOR_CASES = [
  {
    id: 'doors-001-rosa-anc-recovers',
    persona: 'rosa',
    now: '2026-11-20',
    profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
    trials: ALL_TRIALS,
    before: {
      anc: { value: 0.9, observedAt: '2026-11-06' },
      hemoglobin: { value: 8.5, observedAt: '2026-11-06' },
    },
    after: {
      anc: { value: 1.8, observedAt: '2026-11-19' },
      hemoglobin: { value: 10.8, observedAt: '2026-11-19' },
    },
    changed: ['anc', 'hemoglobin'],
  },
  {
    id: 'doors-002-rosa-anc-drops',
    persona: 'rosa',
    now: '2026-11-20',
    profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
    trials: ALL_TRIALS,
    before: {},
    after: { anc: { value: 0.9, observedAt: '2026-11-06' } },
    changed: ['anc'],
  },
  {
    id: 'doors-003-daniel-platelets',
    persona: 'daniel',
    now: '2026-11-20',
    profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
    trials: ALL_TRIALS,
    before: {},
    after: { platelets: { value: 92, observedAt: '2026-11-18' } },
    changed: ['platelets'],
  },
];

const CT = [
  'CT CHEST, ABDOMEN AND PELVIS WITH CONTRAST (synthetic)',
  'COMPARISON: CT chest, abdomen and pelvis of 16 October 2026.',
  'FINDINGS: The right lower lobe nodule measures 1.9 cm, previously 2.1 cm. There is a new 6 mm nodule in the left upper lobe. No pleural effusion.',
  'IMPRESSION:',
  '1. New 6 mm nodule in the left upper lobe, too small to characterize.',
  '2. Right lower lobe nodule measures 1.9 cm, previously 2.1 cm.',
  '3. Sclerotic bone lesions, otherwise stable.',
].join('\n');

const NARRATIVE_CASES: { id: string; text: string; reply?: string }[] = [
  { id: 'narrative-001-ct-sections', text: CT },
  {
    id: 'narrative-002-mri-inline',
    text: 'Comparison: MRI brain of 2 October 2026. Findings: Two treated metastases are unchanged in size. Impression: Two treated metastases, stable. No new intracranial lesions.',
  },
  {
    id: 'narrative-003-pathology',
    text: 'SURGICAL PATHOLOGY REPORT\nDiagnosis: Metastatic carcinoma, consistent with breast primary.\nComment: HER2 status differs from the 2024 breast biopsy (IHC 0).',
  },
  { id: 'narrative-004-no-headers', text: 'The lungs are clear. There is a new small nodule.' },
  {
    id: 'narrative-005-model-quote-check',
    text: 'The lungs show a new 4 mm nodule in the right upper lobe. Otherwise stable appearance.',
    reply: JSON.stringify({
      impression: ['A new 4 mm  nodule in the right upper lobe', 'The patient is doing very well.'],
      comparison: ['otherwise stable appearance.', 'short'],
    }),
  },
];

const TERM_EXAMPLES = [
  'New 6 mm nodule in the left upper lobe, too small to characterize.',
  'Sclerotic bone lesions, otherwise stable. No pleural effusion.',
  'Two treated metastases, stable. No new enhancing intracranial lesions.',
  'Mediastinal lymph nodes are not enlarged; ground-glass opacity in the right lower lobe.',
  'Impression: lytic lesion in T8. Comparison: CT of October.',
];

function personaFacts(name: string, patch: Readonly<Record<string, unknown>>): Facts {
  return { ...(loadPersona(name).facts as unknown as Facts), ...(patch as Facts) };
}

function content(): string {
  const trials = (names: readonly string[]) => names.map((n) => loadFixture(n) as CriteriaProgram);
  const doc = {
    _note:
      'Results Before the Call conformance (RBC). Generated from apps/web by src/application/results/conformance.test.ts. Do not edit.',
    diff: DIFF_CASES.map((c) => ({ ...c, expect: diffResults(c.held, c.incoming) })),
    trend: TREND_CASES.map((c) => ({ ...c, expect: trendOf(c.history, c.code) })),
    doors: DOOR_CASES.map((c) => {
      const before = personaFacts(c.persona, c.before);
      const after = personaFacts(c.persona, { ...c.before, ...c.after });
      return {
        ...c,
        expect: resultDoorChanges(
          { facts: before, trials: trials(c.trials), profile: c.profile, verdicts: {}, now: c.now },
          after,
          c.changed,
        ),
      };
    }),
    narrative: NARRATIVE_CASES.map((c) => ({
      ...c,
      expect:
        c.reply !== undefined ? validateNarrative(c.reply, c.text) : readNarrativeRules(c.text),
    })),
    terms: {
      terms: REPORT_TERMS.map((id) => ({
        id,
        patterns: REPORT_PATTERNS[id].map((re) => ({
          source: re.source,
          ignoreCase: re.flags.includes('i'),
        })),
      })),
      examples: TERM_EXAMPLES.map((text) => ({ text, segments: reportSegments(text) })),
    },
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

describe('results conformance vectors', () => {
  const c = content();
  it('packages/conformance/results/results.json matches the web logic', () => {
    if (process.env.UPDATE_FIXTURES === '1') writeFileSync(FILE, c);
    expect(existsSync(FILE), 'results.json is missing: run with UPDATE_FIXTURES=1').toBe(true);
    expect(readFileSync(FILE, 'utf8')).toBe(c);
  });

  const doc = JSON.parse(c) as {
    diff: {
      id: string;
      expect: {
        newLabs: LabValue[];
        backfillLabs: LabValue[];
        newReports: NarrativeReport[];
        backfillReports: NarrativeReport[];
        duplicates: number;
      };
    }[];
    trend: { id: string; expect: ReturnType<typeof trendOf> }[];
    doors: { id: string; expect: ReturnType<typeof resultDoorChanges> }[];
    narrative: { id: string; expect: ReturnType<typeof readNarrativeRules> }[];
  };
  const byId = <T extends { id: string }>(xs: readonly T[], id: string): T => {
    const x = xs.find((v) => v.id === id);
    if (!x) throw new Error(id);
    return x;
  };

  it('diff: shows only what is new, keeps older values as backfill, drops duplicates', () => {
    const d = byId(doc.diff, 'diff-001-new-backfill-duplicates').expect;
    expect(d.newLabs.map((l) => `${l.code} ${l.date} ${l.value}`)).toEqual([
      'anc 2026-11-19 1.8',
      'hemoglobin 2026-11-19 10.80004',
      'anc 2026-11-06 0.9',
      'platelets 2026-10-01 98',
    ]);
    expect(d.backfillLabs.map((l) => `${l.code} ${l.date}`)).toEqual(['anc 2026-10-01']);
    expect(d.newReports.map((r) => r.date)).toEqual(['2026-11-19', '2025-02-12']);
    expect(d.backfillReports.map((r) => r.date)).toEqual(['2026-10-01']);
    expect(d.duplicates).toBe(4);
  });

  it('trend: back inside the range, and the change line', () => {
    const t = byId(doc.trend, 'trend-001-back-in-range').expect;
    expect(t.points.map((p) => p.value)).toEqual([2.1, 0.9, 1.8]);
    expect(t.change).toMatchObject({
      kind: 'UP',
      from: 0.9,
      to: 1.8,
      delta: 0.9,
      range: 'BACK_IN_RANGE',
    });
    expect(byId(doc.trend, 'trend-004-out-of-range').expect.change?.range).toBe('OUT_OF_RANGE');
    expect(byId(doc.trend, 'trend-002-first').expect.change?.kind).toBe('FIRST');
    expect(byId(doc.trend, 'trend-005-empty').expect.change).toBeNull();
  });

  it('doors: a recovered ANC makes blood-count rules pass again', () => {
    const up = byId(doc.doors, 'doors-001-rosa-anc-recovers').expect;
    expect(up.rules.find((r) => r.category === 'BLOOD_COUNT')?.nowPass.length).toBeGreaterThan(0);
    const down = byId(doc.doors, 'doors-002-rosa-anc-drops').expect;
    expect(down.rules.find((r) => r.category === 'BLOOD_COUNT')?.nowFail.length).toBeGreaterThan(0);
  });

  it('narrative: verbatim sentences only; a sentence not in the report is dropped', () => {
    const ct = byId(doc.narrative, 'narrative-001-ct-sections').expect;
    expect(ct.method).toBe('RULES');
    expect(ct.changes[0]).toBe(
      'New 6 mm nodule in the left upper lobe, too small to characterize.',
    );
    expect(ct.comparison).toEqual(['CT chest, abdomen and pelvis of 16 October 2026.']);
    expect(byId(doc.narrative, 'narrative-004-no-headers').expect.method).toBe('NONE');
    const m = byId(doc.narrative, 'narrative-005-model-quote-check').expect;
    expect(m.method).toBe('DEVICE_MODEL');
    expect(m.dropped).toBe(2);
    expect(m.impression).toEqual(['A new 4 mm  nodule in the right upper lobe']);
  });
});
