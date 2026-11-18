// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePage, projectStudy, type RegistryStudy } from '@inclusion/trials';
import { describe, expect, it } from 'vitest';
import { DRIFT_CALL_CAP, runDrift, type DriftCandidate, type DriftOutcome } from './drift';
import { Pacer, type Clock } from './pacer';
import { ModelError, type ModelPort } from './worker';

const page = parsePage(
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL('../../../../packages/trials/test/fixtures/ctgov-page.json', import.meta.url),
      ),
      'utf8',
    ),
  ),
);
const study = projectStudy(page.studies[0] ?? {}) as RegistryStudy;
const HASH = `sha256:${'b'.repeat(64)}`;
const reply = JSON.stringify({
  scope: ['BREAST'],
  plainSummary: 'A study.',
  hard: [
    {
      kind: 'INCLUSION',
      fact: 'age_years',
      op: 'gte',
      value: '18',
      key: true,
      rescreened: false,
      span: 'Age >= 18 years',
    },
  ],
  soft: [],
  burden: [],
});
const noWait: Clock = { now: () => 0, sleep: async () => {} };
const probe = (nctId: string, over: Partial<DriftCandidate> = {}) => ({
  nctId,
  day: '2026-11-18',
  sourceHash: HASH,
  compilerVersion: '2026.11.3',
  ...over,
});

function setup(probes: ReturnType<typeof probe>[], model: ModelPort) {
  const written: DriftCandidate[] = [];
  const outcomes: DriftOutcome[] = [];
  const deps = {
    drift: {
      probes: async () => probes,
      complete: async (c: DriftCandidate) => void written.push(c),
    },
    registry: {
      get: async (id: string) =>
        id === 'NCT00000404'
          ? undefined
          : { study: { ...study, nctId: id }, sourceHash: HASH, scopeStatus: 'IN_SCOPE' as const },
    },
    model,
    pacer: new Pacer(6000, noWait),
  };
  return { deps, written, outcomes };
}

describe('runDrift', () => {
  it('recompiles each probe once with its own prompt version, and writes it for checkDrift', async () => {
    const prompts: string[] = [];
    const { deps, written, outcomes } = setup([probe('NCT00000001')], {
      compile: async (p) => (prompts.push(p), reply),
    });
    await runDrift(deps, 'gemini-test', new AbortController().signal, (o) => outcomes.push(o));
    expect(outcomes).toEqual([{ kind: 'RECOMPILED', nctId: 'NCT00000001' }]);
    expect(prompts).toHaveLength(1);
    expect(written[0]).toMatchObject({
      nctId: 'NCT00000001',
      day: '2026-11-18',
      compilerVersion: '2026.11.3',
      model: 'gemini-test',
    });
    expect(written[0]?.program.compilerVersion).toBe('2026.11.3');
  });

  it('skips a probe whose record changed or whose prompt is no longer shipped, without a call', async () => {
    let calls = 0;
    const { deps, outcomes } = setup(
      [
        probe('NCT00000002', { sourceHash: 'sha256:other' }),
        probe('NCT00000003', { compilerVersion: '1999.1.1' }),
        probe('NCT00000404'),
      ],
      { compile: async () => (calls++, reply) },
    );
    await runDrift(deps, 'm', new AbortController().signal, (o) => outcomes.push(o));
    expect(outcomes.map((o) => o.kind)).toEqual(['SKIPPED', 'SKIPPED', 'SKIPPED']);
    expect(calls).toBe(0);
  });

  it('never makes more calls than the cap, and stops on a quota error', async () => {
    let calls = 0;
    const many = Array.from({ length: DRIFT_CALL_CAP + 5 }, (_, i) =>
      probe(`NCT${String(i).padStart(8, '0')}`),
    );
    const { deps } = setup(many, { compile: async () => (calls++, reply) });
    await runDrift(deps, 'm', new AbortController().signal, () => undefined);
    expect(calls).toBe(DRIFT_CALL_CAP);

    let quotaCalls = 0;
    const quota = setup(many, {
      compile: async () => {
        quotaCalls++;
        throw new ModelError('QUOTA');
      },
    });
    await runDrift(quota.deps, 'm', new AbortController().signal, (o) => quota.outcomes.push(o));
    expect(quotaCalls).toBe(1);
    expect(quota.outcomes).toEqual([{ kind: 'FAILED', nctId: 'NCT00000000', code: 'QUOTA' }]);
  });
});
