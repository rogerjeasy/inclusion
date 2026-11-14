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

async function candidate(span = 'Age >= 18 years'): Promise<{ c: CandidateDoc; r: RegistryDoc }> {
  const hash = await sourceHash(study);
  const { program, issues } = await assemble({
    study,
    sourceHash: hash,
    compilerVersion: '2026.11.1',
    output: {
      scope: ['BREAST'],
      plainSummary: 'This study tests a new drug for breast cancer that has spread.',
      hard: [
        {
          kind: 'INCLUSION',
          fact: 'age_years',
          op: 'gte',
          value: '18',
          key: true,
          rescreened: false,
          span,
        },
      ],
      soft: [],
      burden: [],
    },
  });
  return {
    c: { nctId: study.nctId, sourceHash: hash, compilerVersion: '2026.11.1', program, issues },
    r: { study, sourceHash: hash, scopeStatus: 'IN_SCOPE' },
  };
}

describe('decide', () => {
  it('publishes a passing candidate with the registry sites and AUTO_ACCEPTED', async () => {
    const { c, r } = await candidate();
    const d = await decide(c, r, 0);
    expect(d.kind).toBe('PUBLISH');
    if (d.kind !== 'PUBLISH') return;
    expect(d.audit).toBe(false);
    expect(d.trial.sites).toHaveLength(2);
    expect(d.trial.review).toEqual({ status: 'AUTO_ACCEPTED' });
  });

  it('marks a passing candidate for audit when it falls in the sample', async () => {
    const { c, r } = await candidate();
    const d = await decide(c, r, 1);
    expect(d).toMatchObject({ kind: 'PUBLISH', audit: true });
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
