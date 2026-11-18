import { describe, expect, it } from 'vitest';
import { planJudging, screen, type Verdict } from '../../apps/web/src/domain';
import { E4_INPUTS as inputs } from './benchmarks';
import { ndcg, runE4, type E4Persona } from './e4';
import { promptOracle } from './fakes';
import { CallMeter, fakeBackend, type ModelBackend, type ModelTask } from './model';

const { bench, trials } = inputs;
const personaOf = (task: ModelTask): E4Persona => {
  const p = bench.personas.find((x) => x.id === task.id.split(':')[1]);
  if (!p) throw new Error(task.id);
  return p;
};

/** A perfect judge: every question answered with its labelled verdict. */
const oracle: ModelBackend = fakeBackend((task) =>
  promptOracle(task, (qhash) => {
    const v = personaOf(task).verdicts[qhash];
    if (v === undefined) throw new Error(`${task.id}: no label for ${qhash}`);
    return v;
  }),
);

/** A reckless judge: always the answer that lets the patient in. */
const reckless: ModelBackend = fakeBackend((task) =>
  promptOracle(task, (qhash) => {
    const q = trials.flatMap((t) => t.soft).find((s) => s.qhash === qhash);
    return (q?.kind === 'EXCLUSION' ? 'DOES_NOT_APPLY' : 'APPLIES') as Verdict;
  }),
);

describe('e2e-e4-v1 benchmark', () => {
  it('labels every trial for every patient, exactly once', () => {
    const ids = trials.map((t) => t.nctId).sort();
    expect(new Set(ids).size).toBe(15);
    for (const p of bench.personas) {
      const labelled = [...Object.keys(p.expected.groups), ...Object.keys(p.expected.excluded)];
      expect(labelled.sort(), p.id).toEqual(ids);
      const relevant = Object.entries(p.expected.groups)
        .filter(([, g]) => g !== 'NOT_A_MATCH')
        .map(([id]) => id)
        .sort();
      expect([...p.expected.ranking].sort(), p.id).toEqual(relevant);
    }
  });

  it('names the conformance fixtures it loads', () => {
    expect(trials.slice(0, bench.fixtures.length).map((t) => `${t.nctId}.json`)).toEqual(
      bench.fixtures,
    );
  });

  it('the engine with the labelled verdicts reproduces every hand label', () => {
    for (const p of bench.personas) {
      const r = screen({
        facts: inputs.factsOf(p),
        trials,
        profile: p.profile,
        verdicts: p.verdicts,
        now: bench.now,
      });
      expect(Object.fromEntries(r.trials.map((t) => [t.nctId, t.group])), p.id).toEqual(
        p.expected.groups,
      );
      expect(Object.fromEntries(r.excluded.map((e) => [e.nctId, e.reason])), p.id).toEqual(
        p.expected.excluded,
      );
      expect(r.ranking, p.id).toEqual(p.expected.ranking);
    }
  });

  it('has a label for every question the shortlist sends to the judge', () => {
    for (const p of bench.personas) {
      const base = { facts: inputs.factsOf(p), trials, profile: p.profile, now: bench.now };
      const asked = planJudging(screen({ ...base, verdicts: {} }), trials, {}).flatMap((b) =>
        b.questions.map((q) => q.qhash),
      );
      for (const q of asked) expect(Object.keys(p.verdicts), `${p.id}: ${q}`).toContain(q);
    }
  });
});

describe('E4 scoring', () => {
  it('computes NDCG@10 with gain 2 for Possible match and 1 for Needs a conversation', () => {
    const expected = { A: 'POSSIBLE_MATCH', B: 'NEEDS_CONVERSATION', C: 'NOT_A_MATCH' } as const;
    expect(ndcg(['A', 'B'], expected)).toBe(1);
    expect(ndcg(['B', 'A'], expected)).toBeLessThan(1);
    expect(ndcg([], expected)).toBe(0);
    expect(ndcg([], { C: 'NOT_A_MATCH' })).toBeNull();
  });

  it('a perfect judge reproduces every group and every ranking through the app screening', async () => {
    const r = await runE4(inputs, oracle);
    expect(r.metrics.groupAgreement).toBe(1);
    expect(r.metrics.exclusionAgreement).toBe(1);
    expect(r.metrics.exactOrder).toBe(bench.personas.length);
    expect(r.metrics.unsafe).toBe(0);
    expect(r.metrics.meanNdcg10).toBe(1);
  });

  it('rules-only screening is never unsafe: unjudged questions keep trials in a conversation', async () => {
    const r = await runE4(inputs, null);
    expect(r.personas.every((p) => p.rulesOnly)).toBe(true);
    expect(r.metrics.unsafe).toBe(0);
    expect(r.metrics.lost).toBe(0);
    expect(r.metrics.groupAgreement).toBeLessThan(1);
    const p06 = r.personas.find((p) => p.id === 'p06');
    expect(p06?.pairs.find((x) => x.nctId === 'NCT99400005')?.actual).toBe('NEEDS_CONVERSATION');
  });

  it('a judge that always favours the patient shows unsafe Possible matches', async () => {
    const r = await runE4(inputs, reckless);
    expect(r.metrics.unsafe).toBeGreaterThan(0);
    const p06 = r.personas.find((p) => p.id === 'p06');
    expect(p06?.pairs.find((x) => x.nctId === 'NCT99400005')?.actual).toBe('POSSIBLE_MATCH');
  });

  it('a capped run marks the patients it could not finish as not measured', async () => {
    const meter = new CallMeter(oracle, { maxCalls: 1 });
    const r = await runE4(inputs, meter);
    expect(r.metrics.complete).toBe(false);
    expect(r.metrics.measured).toBeLessThan(bench.personas.length);
  });
});
