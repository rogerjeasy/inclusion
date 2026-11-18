import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  assemble,
  parsePage,
  projectStudy,
  questionHash,
  sourceHash,
  type RegistryStudy,
} from '@inclusion/trials';
import {
  applyEdits,
  decideReview,
  ReviewInputError,
  type ReviewItem,
} from '../src/review/decide.js';
import type { RegistryDoc } from '../src/validate/decide.js';

const page = parsePage(
  JSON.parse(
    readFileSync(
      new URL('../../packages/trials/test/fixtures/ctgov-page.json', import.meta.url),
      'utf8',
    ),
  ),
);
const study = projectStudy(page.studies[0] ?? {}) as RegistryStudy;
const TODAY = '2026-11-20';
const AGE = {
  kind: 'INCLUSION',
  fact: 'age_years',
  op: 'gte',
  value: '18',
  key: true,
  rescreened: false,
  span: 'Age >= 18 years',
};

async function fixture(hardAge = '18') {
  const hash = await sourceHash(study);
  const { program } = await assemble({
    study,
    sourceHash: hash,
    compilerVersion: '2026.11.1',
    output: {
      scope: ['BREAST'],
      plainSummary: 'This study tests a new drug for breast cancer that has spread.',
      hard: [{ ...AGE, value: hardAge }],
      soft: [],
      burden: [],
    },
  });
  const item: ReviewItem = {
    nctId: study.nctId,
    status: 'OPEN',
    sourceHash: hash,
    compilerVersion: '2026.11.1',
    program,
  };
  const registry: RegistryDoc = { study, sourceHash: hash, scopeStatus: 'IN_SCOPE' };
  return { item, registry };
}

describe('decideReview', () => {
  it('publishes an accepted trial as REVIEWED with current sites', async () => {
    const { item, registry } = await fixture();
    const o = await decideReview({ nctId: item.nctId, action: 'ACCEPT' }, item, registry, TODAY);
    expect(o.kind).toBe('PUBLISH');
    if (o.kind !== 'PUBLISH') return;
    expect(o.trial.review).toEqual({ status: 'REVIEWED', reviewedAt: TODAY });
    expect(o.trial.sites).toHaveLength(2);
  });

  it('keeps the G4 agreement on an accepted program, never on one the reviewer rewrote', async () => {
    const { item: base, registry } = await fixture();
    const item = { ...base, doubleCompileAgreement: 0.6 };
    const accepted = await decideReview(
      { nctId: item.nctId, action: 'ACCEPT' },
      item,
      registry,
      TODAY,
    );
    expect(accepted).toMatchObject({
      kind: 'PUBLISH',
      trial: { review: { status: 'REVIEWED', reviewedAt: TODAY, doubleCompileAgreement: 0.6 } },
    });
    const edited = await decideReview(
      { nctId: item.nctId, action: 'EDIT', edits: { plainSummary: item.program.plainSummary } },
      item,
      registry,
      TODAY,
    );
    expect(edited.kind === 'PUBLISH' && edited.trial.review).toEqual({
      status: 'REVIEWED',
      reviewedAt: TODAY,
    });
  });

  it('asks the reviewer to confirm a registry disagreement before publishing it', async () => {
    const { item, registry } = await fixture('21');
    const first = await decideReview(
      { nctId: item.nctId, action: 'ACCEPT' },
      item,
      registry,
      TODAY,
    );
    expect(first).toEqual({
      kind: 'NEEDS_OVERRIDE',
      warnings: [{ gate: 'G2', code: 'AGE_MIN_MISMATCH' }],
    });
    const second = await decideReview(
      { nctId: item.nctId, action: 'ACCEPT', overrideWarnings: true },
      item,
      registry,
      TODAY,
    );
    expect(second).toMatchObject({
      kind: 'PUBLISH',
      warnings: [{ gate: 'G2', code: 'AGE_MIN_MISMATCH' }],
    });
  });

  it('re-runs the gates on an edit and blocks a paraphrased span or a banned word, even with override', async () => {
    const { item, registry } = await fixture();
    const blocked = await decideReview(
      {
        nctId: item.nctId,
        action: 'EDIT',
        overrideWarnings: true,
        edits: {
          hard: [{ ...item.program.hard[0], span: 'adults only' }],
          plainSummary: 'You are eligible for this study.',
        },
      },
      item,
      registry,
      TODAY,
    );
    expect(blocked.kind).toBe('BLOCKED');
    if (blocked.kind !== 'BLOCKED') return;
    expect(blocked.failures.map((f) => `${f.gate}:${f.code}`)).toEqual(
      expect.arrayContaining(['G3:SPAN_NOT_VERBATIM', 'G5:BANNED_WORD']),
    );
  });

  it('publishes a valid edit and recomputes question hashes', async () => {
    const { item, registry } = await fixture();
    const question = 'The patient has HER2-low breast cancer.';
    const o = await decideReview(
      {
        nctId: item.nctId,
        action: 'EDIT',
        edits: {
          soft: [
            {
              id: 's1',
              kind: 'INCLUSION',
              key: true,
              span: 'HER2-low (IHC 1+ or IHC 2+/ISH-negative)',
              question,
              plainQuestion: 'Is your breast cancer HER2-low?',
              facts: ['her2_status'],
              qhash: 'sha256:00000000',
            },
          ],
        },
      },
      item,
      registry,
      TODAY,
    );
    expect(o.kind).toBe('PUBLISH');
    if (o.kind === 'PUBLISH') expect(o.trial.soft[0]?.qhash).toBe(await questionHash(question));
  });

  it('never lets an edit change identity or versions', async () => {
    const { item } = await fixture();
    await expect(applyEdits(item.program, { nctId: 'NCT00000001' })).rejects.toBeInstanceOf(
      ReviewInputError,
    );
    await expect(applyEdits(item.program, { sites: [] })).rejects.toBeInstanceOf(ReviewInputError);
    await expect(applyEdits(item.program, 'x')).rejects.toBeInstanceOf(ReviewInputError);
  });

  it('closes a decision on a trial the registry has moved past', async () => {
    const { item, registry } = await fixture();
    expect(
      await decideReview(
        { nctId: item.nctId, action: 'ACCEPT' },
        item,
        { ...registry, sourceHash: 'sha256:new' },
        TODAY,
      ),
    ).toEqual({ kind: 'STALE' });
    expect(
      await decideReview({ nctId: item.nctId, action: 'REJECT' }, item, undefined, TODAY),
    ).toEqual({ kind: 'STALE' });
  });

  it('rejects without running the gates', async () => {
    const { item, registry } = await fixture();
    expect(
      await decideReview({ nctId: item.nctId, action: 'REJECT' }, item, registry, TODAY),
    ).toEqual({ kind: 'REJECTED' });
  });
});
