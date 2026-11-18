import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  assemble,
  parsePage,
  projectStudy,
  sourceHash,
  type RegistryStudy,
} from '@inclusion/trials';
import { decide, type CandidateDoc, type RegistryDoc } from '../src/validate/decide.js';

const page = parsePage(
  JSON.parse(
    readFileSync(
      new URL('../../packages/trials/test/fixtures/ctgov-page.json', import.meta.url),
      'utf8',
    ),
  ),
);
const study = projectStudy(page.studies[0] ?? {}) as RegistryStudy;

const AGE = {
  kind: 'INCLUSION',
  fact: 'age_years',
  op: 'gte',
  value: '18',
  key: true,
  rescreened: false,
  span: 'Age >= 18 years',
};
const LVEF = { ...AGE, fact: 'lvef_percent', value: '50', span: 'LVEF >= 50%' };

async function compiled(hash: string, hard: (typeof AGE)[]) {
  return assemble({
    study,
    sourceHash: hash,
    compilerVersion: '2026.11.1',
    output: {
      scope: ['BREAST'],
      plainSummary: 'This study tests a new drug for breast cancer that has spread.',
      hard,
      soft: [],
      burden: [],
    },
  });
}

async function candidate(
  span = 'Age >= 18 years',
  passB?: (typeof AGE)[],
): Promise<{ c: CandidateDoc; r: RegistryDoc }> {
  const hash = await sourceHash(study);
  const { program, issues } = await compiled(hash, [{ ...AGE, span }]);
  const second = passB === undefined ? {} : { second: (await compiled(hash, passB)).program };
  return {
    c: {
      nctId: study.nctId,
      sourceHash: hash,
      compilerVersion: '2026.11.1',
      program,
      issues,
      ...second,
    },
    r: { study, sourceHash: hash, scopeStatus: 'IN_SCOPE' },
  };
}
const settings = (reviewSampleRate: number, doubleCompileThreshold = 0.9) => ({
  reviewSampleRate,
  doubleCompileThreshold,
});

describe('decide', () => {
  it('publishes a passing, double-compiled candidate with the sites, AUTO_ACCEPTED and its agreement', async () => {
    const { c, r } = await candidate('Age >= 18 years', [AGE]);
    const d = await decide(c, r, settings(0));
    expect(d.kind).toBe('PUBLISH');
    if (d.kind !== 'PUBLISH') return;
    expect(d.audit).toBe(false);
    expect(d.trial.sites).toHaveLength(2);
    expect(d.trial.review).toEqual({ status: 'AUTO_ACCEPTED', doubleCompileAgreement: 1 });
    expect(d.doubleCompile?.agreement).toBe(1);
  });

  it('publishes a candidate in the audit sample as NEEDS_REVIEW, so the apps say so', async () => {
    const { c, r } = await candidate();
    const d = await decide(c, r, settings(1));
    expect(d).toMatchObject({ kind: 'PUBLISH', audit: true });
    if (d.kind === 'PUBLISH') expect(d.trial.review).toEqual({ status: 'NEEDS_REVIEW' });
  });

  it('G4: sends a candidate whose passes disagree to review, with what each pass found', async () => {
    const { c, r } = await candidate('Age >= 18 years', [AGE, LVEF]);
    const d = await decide(c, r, settings(0));
    expect(d).toMatchObject({
      kind: 'REVIEW',
      failures: [{ gate: 'G4', code: 'LOW_AGREEMENT', detail: '0.50' }],
      doubleCompile: { agreement: 0.5, onlyA: [], onlyB: ['INCLUSION lvef_percent gte 50'] },
    });
    // The Remote Config threshold decides.
    expect((await decide(c, r, settings(0, 0.5))).kind).toBe('PUBLISH');
  });

  it('keeps a single-pass candidate in the 25% audit sample whatever Remote Config says', async () => {
    const ids = Array.from({ length: 200 }, (_, i) => `NCT${String(i).padStart(8, '0')}`);
    const { c, r } = await candidate();
    let audited = 0;
    for (const nctId of ids) {
      const d = await decide({ ...c, nctId }, r, settings(0));
      if (d.kind === 'PUBLISH' && d.audit) audited++;
    }
    expect(audited).toBeGreaterThan(25);
    expect(audited).toBeLessThan(80);
  });

  it('sends a failing candidate to review with its failures', async () => {
    const { c, r } = await candidate('age 18+');
    const d = await decide(c, r);
    // G3 drops the only rule, so G5 then finds no inclusion criteria left.
    expect(d).toMatchObject({
      kind: 'REVIEW',
      failures: [
        { gate: 'G3', code: 'SPAN_NOT_VERBATIM', detail: 'h1' },
        { gate: 'G5', code: 'NO_INCLUSION_CRITERIA' },
      ],
    });
    if (d.kind === 'REVIEW') expect(d.program.hard).toEqual([]);
  });

  it('discards candidates the registry has moved past', async () => {
    const { c, r } = await candidate();
    expect(await decide(c, undefined)).toEqual({ kind: 'STALE', reason: 'NO_REGISTRY' });
    expect(await decide(c, { ...r, scopeStatus: 'WITHDRAWN' })).toEqual({
      kind: 'STALE',
      reason: 'WITHDRAWN',
    });
    expect(await decide(c, { ...r, sourceHash: 'sha256:new' })).toEqual({
      kind: 'STALE',
      reason: 'SOURCE_CHANGED',
    });
  });
});
