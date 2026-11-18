import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CriteriaProgram1 } from '@inclusion/trials';
import { driftResult, sampleForDrift } from '../src/drift/drift.js';

const template = JSON.parse(
  readFileSync(
    new URL('../../packages/conformance/fixtures/NCT99000001.json', import.meta.url),
    'utf8',
  ),
) as CriteriaProgram1;

const trials = Array.from({ length: 50 }, (_, i) => ({
  nctId: `NCT${String(i).padStart(8, '0')}`,
  sourceHash: `sha256:${i}`,
  compilerVersion: i === 0 ? '1999.1.1' : '2026.11.3',
}));

describe('sampleForDrift', () => {
  it('picks the requested number, reproducibly for a day and differently the next day', () => {
    const a = sampleForDrift(trials, '2026-11-18', 5);
    expect(a).toHaveLength(5);
    expect(sampleForDrift([...trials].reverse(), '2026-11-18', 5)).toEqual(a);
    expect(sampleForDrift(trials, '2026-11-19', 5)).not.toEqual(a);
    expect(sampleForDrift(trials, '2026-11-18', 0)).toEqual([]);
  });

  it('only samples trials whose prompt version is still shipped', () => {
    expect(sampleForDrift(trials, '2026-11-18', 100).map((t) => t.nctId)).not.toContain(
      'NCT00000000',
    );
  });
});

describe('driftResult', () => {
  it('reports a stable recompile', () => {
    const renumbered = { ...template, hard: [...template.hard].reverse() };
    expect(driftResult(template, renumbered, 'gemini-x')).toMatchObject({
      agreement: 1,
      drifted: false,
      changeCount: 0,
      model: 'gemini-x',
    });
  });

  it('reports a recompile that reads a rule differently, with its wording', () => {
    const [first, ...rest] = template.hard;
    if (first === undefined) throw new Error('fixture has no hard rule');
    const moved = { ...template, hard: [{ ...first, value: 21 } as typeof first, ...rest] };
    const r = driftResult(template, moved, 'gemini-x');
    expect(r.drifted).toBe(true);
    expect(r.agreement).toBeLessThan(1);
    expect(r.changes[0]).toMatchObject({ kind: 'CHANGED', rule: 'HARD', criterionId: first.id });
  });

  it('counts a scope disagreement as drift', () => {
    const r = driftResult(template, { ...template, scope: ['NSCLC'] }, 'm');
    expect(r).toMatchObject({ scopeAgrees: false, drifted: true });
  });
});
