import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  auditSampleRate,
  compiledAgeBounds,
  compiledSexes,
  DEFAULT_DOUBLE_COMPILE_THRESHOLD,
  inReviewSample,
  SINGLE_PASS_REVIEW_SAMPLE_RATE,
  publishable,
  readingGrade,
  summaryVocabulary,
  registryAgeYears,
  runGates,
} from '../src/gates.ts';
import {
  assemble,
  parsePage,
  projectStudy,
  type CompilerOutput,
  type RegistryStudy,
} from '../src/index.ts';

const page = parsePage(
  JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/ctgov-page.json'), 'utf8')),
);
const study = projectStudy(page.studies[0] ?? {}) as RegistryStudy;
const HASH = `sha256:${'c'.repeat(64)}`;

type Hard = CompilerOutput['hard'][number];
type Soft = CompilerOutput['soft'][number];
const AGE: Hard = {
  kind: 'INCLUSION',
  fact: 'age_years',
  op: 'gte',
  value: '18',
  key: true,
  rescreened: false,
  span: 'Age >= 18 years',
};
const BRAIN: Hard = {
  kind: 'EXCLUSION',
  fact: 'brain_mets_status',
  op: 'in',
  value: 'ACTIVE',
  key: true,
  rescreened: false,
  span: 'Active or untreated brain metastases',
};
const HER2: Soft = {
  kind: 'INCLUSION',
  key: true,
  question: 'The patient has HER2-low breast cancer.',
  plainQuestion: 'Is your breast cancer HER2-low?',
  facts: ['her2_status'],
  span: 'HER2-low (IHC 1+ or IHC 2+/ISH-negative)',
};

const base: CompilerOutput = {
  scope: ['BREAST'],
  plainSummary:
    'This study tests a new drug for breast cancer that has spread. It is compared with a usual drug.',
  hard: [AGE, BRAIN],
  soft: [HER2],
  burden: [{ item: 'RANDOMIZED', value: 'YES', span: 'Allocation: RANDOMIZED' }],
};

async function gate(over: Partial<CompilerOutput> = {}, s: RegistryStudy = study) {
  const { program, issues } = await assemble({
    study: s,
    sourceHash: HASH,
    compilerVersion: '2026.11.1',
    output: { ...base, ...over },
  });
  return runGates({ program, issues, study: s });
}
const codes = (r: Awaited<ReturnType<typeof gate>>) => r.failures.map((f) => `${f.gate}:${f.code}`);

describe('runGates', () => {
  it('passes a grounded, consistent program', async () => {
    const r = await gate();
    expect(r.failures).toEqual([]);
    expect(r.pass).toBe(true);
  });

  it('G3: drops a paraphrased span and fails the trial', async () => {
    const r = await gate({
      hard: [
        ...base.hard,
        {
          kind: 'INCLUSION',
          fact: 'ecog',
          op: 'lte',
          value: '1',
          key: true,
          rescreened: false,
          span: 'ECOG 0 or 1',
        },
      ],
    });
    expect(codes(r)).toEqual(['G3:SPAN_NOT_VERBATIM']);
    expect(r.failures[0]?.detail).toBe('h3');
    expect(r.program.hard.map((h) => h.id)).toEqual(['h1', 'h2']);
  });

  it('G1: anything the assembler dropped sends the trial to review', async () => {
    const r = await gate({
      hard: [
        ...base.hard,
        {
          kind: 'INCLUSION',
          fact: 'nope',
          op: 'eq',
          value: '1',
          key: true,
          rescreened: false,
          span: 'x',
        },
      ],
    });
    expect(codes(r)).toEqual(['G1:DROPPED_UNKNOWN_FACT']);
  });

  it('G1: an empty scope fails the schema', async () => {
    const r = await gate({ scope: [] });
    expect(codes(r)).toEqual(expect.arrayContaining(['G1:SCHEMA', 'G1:DROPPED_SCOPE_EMPTY']));
  });

  it('G2: a compiled minimum age the registry does not state', async () => {
    const r = await gate({
      hard: [{ ...AGE, value: '21' }, BRAIN],
    });
    expect(codes(r)).toEqual(['G2:AGE_MIN_MISMATCH']);
  });

  it('G2: a maximum age missing from the registry, and a sex restriction it does not have', async () => {
    const r = await gate({
      hard: [
        ...base.hard,
        {
          kind: 'INCLUSION',
          fact: 'age_years',
          op: 'lte',
          value: '75',
          key: true,
          rescreened: false,
          span: 'Age >= 18 years',
        },
        {
          kind: 'INCLUSION',
          fact: 'sex_at_birth',
          op: 'eq',
          value: 'FEMALE',
          key: true,
          rescreened: false,
          span: 'Age >= 18 years',
        },
      ],
    });
    expect(codes(r)).toEqual(['G2:AGE_MAX_MISMATCH', 'G2:SEX_MISMATCH']);
  });

  it('G2: agrees with the registry when the bounds match', async () => {
    const s: RegistryStudy = {
      ...study,
      eligibility: { ...study.eligibility, maximumAge: '75 Years', sex: 'FEMALE' },
    };
    const r = await gate(
      {
        hard: [
          ...base.hard,
          {
            kind: 'EXCLUSION',
            fact: 'age_years',
            op: 'gte',
            value: '76',
            key: true,
            rescreened: false,
            span: 'Age >= 18 years',
          },
          {
            kind: 'EXCLUSION',
            fact: 'sex_at_birth',
            op: 'eq',
            value: 'MALE',
            key: true,
            rescreened: false,
            span: 'Age >= 18 years',
          },
        ],
      },
      s,
    );
    expect(r.failures).toEqual([]);
  });

  it('G5: no inclusion criteria, the word "eligible", or a summary written for clinicians', async () => {
    const r = await gate({
      hard: [BRAIN],
      soft: [{ ...HER2, kind: 'EXCLUSION', plainQuestion: 'Are you eligible for HER2 therapy?' }],
      plainSummary:
        'This randomized, multicenter, open-label investigation evaluates the antineoplastic pharmacodynamics of trastuzumab deruxtecan administered intravenously in individuals with histologically confirmed unresectable metastatic adenocarcinoma.',
    });
    expect(codes(r)).toEqual(['G5:NO_INCLUSION_CRITERIA', 'G5:BANNED_WORD', 'G5:READING_GRADE']);
  });
});

describe('G2 fails closed', () => {
  const h = (kind: 'INCLUSION' | 'EXCLUSION', fact: string, op: string, value: unknown) =>
    ({ id: 'h1', kind, span: 's', fact, op, value }) as never;

  it('flags age rules it cannot model', () => {
    expect(compiledAgeBounds([h('INCLUSION', 'age_years', 'eq', 18)]).unsupported).toBe(true);
    expect(compiledAgeBounds([h('INCLUSION', 'age_years', 'in', [18, 19])]).unsupported).toBe(true);
    expect(
      compiledAgeBounds([h('EXCLUSION', 'age_years', 'between', { min: 40, max: 50 })]).unsupported,
    ).toBe(true);
    expect(compiledAgeBounds([h('INCLUSION', 'age_years', 'gte', 18)]).unsupported).toBeUndefined();
  });

  it('reads every sex rule shape the right way round', () => {
    const allowed = (kind: 'INCLUSION' | 'EXCLUSION', op: string, v: unknown) => [
      ...(compiledSexes([h(kind, 'sex_at_birth', op, v)]).allowed ?? []),
    ];
    expect(allowed('INCLUSION', 'eq', 'FEMALE')).toEqual(['FEMALE']);
    expect(allowed('INCLUSION', 'in', ['FEMALE'])).toEqual(['FEMALE']);
    expect(allowed('INCLUSION', 'notIn', ['MALE'])).toEqual(['FEMALE']);
    expect(allowed('EXCLUSION', 'eq', 'MALE')).toEqual(['FEMALE']);
    expect(allowed('EXCLUSION', 'notIn', ['FEMALE'])).toEqual(['FEMALE']);
  });

  it('fails an INCLUSION notIn rule that contradicts a female-only registry', async () => {
    const s: RegistryStudy = { ...study, eligibility: { ...study.eligibility, sex: 'FEMALE' } };
    const r = await gate(
      {
        hard: [
          AGE,
          BRAIN,
          {
            kind: 'INCLUSION',
            fact: 'sex_at_birth',
            op: 'notIn',
            value: 'FEMALE',
            key: true,
            rescreened: false,
            span: 'Age >= 18 years',
          },
        ],
      },
      s,
    );
    expect(codes(r)).toEqual(['G2:SEX_MISMATCH']);
  });

  it('sends an unmodelled age rule to review', async () => {
    const r = await gate({ hard: [{ ...AGE, op: 'eq' }, BRAIN] });
    expect(codes(r)).toContain('G2:AGE_RULE_UNSUPPORTED');
  });
});

describe('helpers', () => {
  it('reads registry ages', () => {
    expect(registryAgeYears('18 Years')).toBe(18);
    expect(registryAgeYears('6 Months')).toBe(0.5);
    expect(registryAgeYears('N/A')).toBeUndefined();
    expect(registryAgeYears(undefined)).toBeUndefined();
  });

  it('derives age bounds from inclusion rules and exclusion complements', () => {
    expect(
      compiledAgeBounds([
        {
          id: 'h1',
          kind: 'INCLUSION',
          span: 's',
          op: 'between',
          fact: 'age_years',
          value: { min: 18, max: 80 },
        },
        { id: 'h2', kind: 'EXCLUSION', span: 's', op: 'gte', fact: 'age_years', value: 76 },
      ]),
    ).toEqual({ min: 18, max: 75 });
  });

  it('scores plain text lower than clinical text', () => {
    expect(
      readingGrade('This study tests a new drug. It is for adults with breast cancer.'),
    ).toBeLessThan(6);
    expect(readingGrade('')).toBe(0);
  });

  it('does not let unavoidable drug and condition names fail a plain summary', () => {
    const summary =
      'This phase 2 study tests an oral drug called osimertinib for adults with advanced non-small cell lung cancer that has an EGFR exon 20 insertion mutation. Phase 2 means researchers are studying how well the drug shrinks tumors and what side effects it causes in a medium-sized group of people.';
    const vocab = summaryVocabulary({
      interventions: [{ name: 'Osimertinib' }],
      arms: [],
      conditions: ['Non-small Cell Lung Cancer', 'EGFR Exon 20 Insertion'],
      keywords: [],
    });
    expect(readingGrade(summary, vocab)).toBeLessThanOrEqual(10);
    // Clinician prose still fails, names or not.
    const clinical =
      'Participants with histologically confirmed unresectable locally advanced or metastatic adenocarcinoma demonstrating epidermal growth factor receptor exon twenty insertion alterations will receive continuous administration.';
    expect(readingGrade(clinical, vocab)).toBeGreaterThan(10);
  });

  it('samples deterministically at roughly the requested rate', async () => {
    const ids = Array.from({ length: 400 }, (_, i) => `NCT${String(i).padStart(8, '0')}`);
    const picked = (await Promise.all(ids.map((id) => inReviewSample(id, HASH, 0.25)))).filter(
      Boolean,
    ).length;
    expect(picked).toBeGreaterThan(60);
    expect(picked).toBeLessThan(140);
    expect(await inReviewSample('NCT00000001', HASH, 0.25)).toBe(
      await inReviewSample('NCT00000001', HASH, 0.25),
    );
    expect(await inReviewSample('NCT00000001', HASH, 0)).toBe(false);
  });

  it('publishes with the current registry sites', async () => {
    const r = await gate();
    const p = publishable(r.program, study, { status: 'AUTO_ACCEPTED' });
    expect(p.sites).toHaveLength(2);
    expect(p.review).toEqual({ status: 'AUTO_ACCEPTED' });
  });
});

describe('G4: double compilation', () => {
  async function program(over: Partial<CompilerOutput> = {}) {
    return (
      await assemble({
        study,
        sourceHash: HASH,
        compilerVersion: '2026.11.3',
        output: { ...base, ...over },
      })
    ).program;
  }
  const LVEF: Hard = { ...AGE, fact: 'lvef_percent', value: '50', span: 'LVEF >= 50%' };

  it('passes when both readings produce the same hard rules, whatever their order and IDs', async () => {
    const a = await program();
    const b = await program({ hard: [BRAIN, AGE], soft: [] });
    const r = runGates({ program: a, issues: [], study, second: b });
    expect(r.failures).toEqual([]);
    expect(r.doubleCompile).toMatchObject({
      agreement: 1,
      onlyA: [],
      onlyB: [],
      scopeAgrees: true,
    });
  });

  it('sends a trial to review below the threshold, naming the rules only one pass found', async () => {
    const a = await program({ hard: [AGE, BRAIN, LVEF] });
    const b = await program({ hard: [AGE, { ...BRAIN, value: 'ACTIVE,TREATED_STABLE' }] });
    const r = runGates({ program: a, issues: [], study, second: b, threshold: 0.9 });
    // Shared: AGE. Only A: BRAIN, LVEF. Only B: BRAIN with another value. 1 / 4.
    expect(r.doubleCompile?.agreement).toBe(0.25);
    expect(r.failures).toContainEqual({ gate: 'G4', code: 'LOW_AGREEMENT', detail: '0.25' });
    expect(r.doubleCompile?.onlyA).toEqual(['h2', 'h3']);
    expect(r.doubleCompile?.onlyB).toEqual([
      'EXCLUSION brain_mets_status in ["ACTIVE","TREATED_STABLE"]',
    ]);
    expect(r.pass).toBe(false);
  });

  it('honours the Remote Config threshold', async () => {
    const a = await program({ hard: [AGE, BRAIN, LVEF] });
    const b = await program({ hard: [AGE, BRAIN] });
    expect(runGates({ program: a, issues: [], study, second: b, threshold: 0.6 }).pass).toBe(true);
    expect(runGates({ program: a, issues: [], study, second: b, threshold: 0.7 }).pass).toBe(false);
    expect(DEFAULT_DOUBLE_COMPILE_THRESHOLD).toBe(0.9);
  });

  it('fails when the passes disagree on the cancers the trial enrolls', async () => {
    const a = await program();
    const b = await program({ scope: ['BREAST', 'NSCLC'] });
    expect(codes(runGates({ program: a, issues: [], study, second: b }))).toContain(
      'G4:SCOPE_DISAGREES',
    );
  });

  it('compares pass B as it would be published: its ungrounded rules do not count', async () => {
    const a = await program();
    const b = await program({ hard: [AGE, BRAIN, { ...LVEF, span: 'paraphrased heart test' }] });
    const r = runGates({ program: a, issues: [], study, second: b });
    expect(r.doubleCompile?.agreement).toBe(1);
    // Pass B's G3 drops are not pass A's failures.
    expect(r.failures).toEqual([]);
  });

  it('agrees when neither pass has a hard rule', async () => {
    const a = await program({ hard: [] });
    const b = await program({ hard: [] });
    expect(runGates({ program: a, issues: [], study, second: b }).doubleCompile?.agreement).toBe(1);
  });

  it('skips G4 for a single-pass candidate, whose audit sample stays at 25% or more', async () => {
    expect((await gate()).doubleCompile).toBeUndefined();
    expect(auditSampleRate(false, 0.1)).toBe(SINGLE_PASS_REVIEW_SAMPLE_RATE);
    expect(auditSampleRate(false, 0.5)).toBe(0.5);
    expect(auditSampleRate(true, 0.1)).toBe(0.1);
  });

  it('ships the agreement with the review status', async () => {
    const r = await gate();
    const p = publishable(r.program, study, {
      status: 'AUTO_ACCEPTED',
      doubleCompileAgreement: 0.95,
    });
    expect(p.review).toEqual({ status: 'AUTO_ACCEPTED', doubleCompileAgreement: 0.95 });
  });
});
