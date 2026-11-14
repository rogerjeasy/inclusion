import { describe, expect, it } from 'vitest';
import type { RegistryStudy } from '@inclusion/trials';
import { planIngest, type PreviousEntry, type SeenStudy } from '../src/ingest/plan.js';

const study = (nctId: string) => ({ nctId }) as unknown as RegistryStudy;
const seen = (nctId: string, sourceHash = 'S', recordHash = 'R'): SeenStudy => ({
  study: study(nctId),
  cancers: ['BREAST'],
  sourceHash,
  recordHash,
});
const prev = (
  sourceHash = 'S',
  recordHash = 'R',
  scopeStatus: PreviousEntry['scopeStatus'] = 'IN_SCOPE',
) => ({
  sourceHash,
  recordHash,
  scopeStatus,
});

describe('planIngest', () => {
  it('queues new trials and amended trials, and only rewrites what changed', () => {
    const previous = new Map([
      ['NCT00000002', prev('S-old')],
      ['NCT00000003', prev('S', 'R-old')],
      ['NCT00000004', prev()],
    ]);
    const plan = planIngest(
      previous,
      [seen('NCT00000001'), seen('NCT00000002'), seen('NCT00000003'), seen('NCT00000004')],
      true,
    );
    expect(plan.enqueue).toEqual([
      { nctId: 'NCT00000001', reason: 'NEW', sourceHash: 'S' },
      { nctId: 'NCT00000002', reason: 'AMENDED', sourceHash: 'S' },
    ]);
    expect(plan.upserts.map((u) => u.study.nctId)).toEqual([
      'NCT00000001',
      'NCT00000002',
      'NCT00000003',
    ]);
    expect(plan.counts).toMatchObject({
      seen: 4,
      new: 1,
      amended: 1,
      updated: 1,
      unchanged: 1,
      withdrawn: 0,
    });
  });

  it('reinstates a withdrawn trial without recompiling it', () => {
    const plan = planIngest(
      new Map([['NCT00000001', prev('S', 'R', 'WITHDRAWN')]]),
      [seen('NCT00000001')],
      true,
    );
    expect(plan.enqueue).toEqual([]);
    expect(plan.upserts).toHaveLength(1);
    expect(plan.counts.reinstated).toBe(1);
  });

  it('recompiles a withdrawn trial that came back amended', () => {
    const plan = planIngest(
      new Map([['NCT00000001', prev('S-old', 'R', 'WITHDRAWN')]]),
      [seen('NCT00000001')],
      true,
    );
    expect(plan.enqueue).toEqual([{ nctId: 'NCT00000001', reason: 'AMENDED', sourceHash: 'S' }]);
  });

  it('withdraws in-scope trials the registry no longer returns', () => {
    const previous = new Map([
      ['NCT00000001', prev()],
      ['NCT00000002', prev()],
      ['NCT00000003', prev('S', 'R', 'WITHDRAWN')],
    ]);
    const plan = planIngest(previous, [seen('NCT00000001')], true);
    expect(plan.withdraw).toEqual(['NCT00000002']);
    expect(plan.counts.withdrawn).toBe(1);
    expect(plan).not.toHaveProperty('withdrawalsSkipped');
  });

  it('withdraws nothing after an incomplete run', () => {
    const plan = planIngest(new Map([['NCT00000002', prev()]]), [seen('NCT00000001')], false);
    expect(plan.withdraw).toEqual([]);
    expect(plan.withdrawalsSkipped).toBe('INCOMPLETE_RUN');
    expect(plan.enqueue).toHaveLength(1);
  });

  it('withdraws nothing when the scope suddenly halves (a query or registry failure)', () => {
    const previous = new Map(
      Array.from({ length: 40 }, (_, i) => [`NCT${String(i).padStart(8, '0')}`, prev()] as const),
    );
    const kept = [...previous.keys()].slice(0, 19).map((id) => seen(id));
    const plan = planIngest(previous, kept, true);
    expect(plan.withdraw).toEqual([]);
    expect(plan.withdrawalsSkipped).toBe('DROP_TOO_LARGE');
  });

  it('allows a large share to close when the scope is small', () => {
    const previous = new Map([
      ['NCT00000001', prev()],
      ['NCT00000002', prev()],
      ['NCT00000003', prev()],
    ]);
    expect(planIngest(previous, [], true).withdraw).toHaveLength(3);
  });
});
