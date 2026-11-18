import { describe, expect, it } from 'vitest';
import { factDef } from '../../apps/web/src/domain';
import type { Candidate } from '../../apps/web/src/records/facts';
import { E2_BENCHMARK as bench } from './benchmarks';
import { planE2, READER_SCOPE, runE2, scoreNote, type NoteItem } from './e2';
import { CallMeter, fakeBackend, type ModelBackend } from './model';

const note = (gold: NoteItem['gold'], text = 'synthetic note'): NoteItem => ({
  id: 't',
  document: 'PATHOLOGY_REPORT',
  text,
  tags: ['t'],
  gold,
  why: 'test',
});
const cand = (id: string, value: Candidate['value'], qualifier?: string): Candidate => ({
  id,
  value,
  method: 'DETERMINISTIC',
  source: { document: 'PATHOLOGY_REPORT', quote: 'synthetic' },
  ...(qualifier !== undefined && { qualifier }),
});
const outcomes = (n: NoteItem, cs: Candidate[]) =>
  Object.fromEntries(scoreNote(n, cs, READER_SCOPE.rules).facts.map((f) => [f.fact, f.outcome]));

/** The lens model's ideal reply: every stated value, quoting the whole (verbatim) note. */
const oracle: ModelBackend = fakeBackend((task) => {
  const n = bench.notes.find((x) => x.id === task.refs[0]) as NoteItem;
  const facts = Object.entries(n.gold).flatMap(([id, g]) => {
    if (!(READER_SCOPE.model as readonly string[]).includes(id) || g.optional) return [];
    const values = g.conflict ?? (g.value === null || g.value === undefined ? [] : [g.value]);
    return values.map((value) => ({ id, value, quote: n.text.slice(0, 300) }));
  });
  return { kind: 'TEXT', text: JSON.stringify({ facts }) };
});

describe('notes-e2-v1 benchmark', () => {
  it('has at least 60 synthetic notes with unique IDs', () => {
    expect(bench.notes.length).toBeGreaterThanOrEqual(60);
    expect(new Set(bench.notes.map((n) => n.id)).size).toBe(bench.notes.length);
  });

  it('labels only lens facts, with values in each fact domain', () => {
    for (const n of bench.notes) {
      expect(n.tags.length, n.id).toBeGreaterThan(0);
      expect(n.text.length, n.id).toBeLessThanOrEqual(6000);
      for (const [id, g] of Object.entries(n.gold)) {
        expect(READER_SCOPE.rules, `${n.id}: ${id}`).toContain(id);
        const def = factDef(id);
        if (!def) throw new Error(id);
        const values = g.conflict ?? (g.value === null || g.value === undefined ? [] : [g.value]);
        if (g.conflict) expect(g.conflict.length, n.id).toBeGreaterThan(1);
        for (const v of values) {
          if (def.kind === 'enum') expect(def.domain, `${n.id}: ${id}`).toContain(v);
          else if (def.kind === 'boolean') expect(typeof v).toBe('boolean');
          else {
            expect(typeof v, `${n.id}: ${id}`).toBe('number');
            expect(v as number).toBeGreaterThanOrEqual(def.minimum ?? 0);
            expect(v as number).toBeLessThanOrEqual(def.maximum ?? Infinity);
          }
        }
        if (g.qualifier !== undefined) expect(def.qualifiers, n.id).toContain(g.qualifier);
      }
    }
  });

  it('includes the edge cases E2 is meant to probe', () => {
    const tags = new Set(bench.notes.flatMap((n) => n.tags));
    for (const t of ['her2-edge', 'pdl1', 'egfr', 'negation', 'historical', 'conflict', 'absent'])
      expect(tags, t).toContain(t);
    const traps = bench.notes.flatMap((n) => Object.values(n.gold).filter((g) => g.value === null));
    expect(traps.length).toBeGreaterThanOrEqual(12);
  });
});

describe('E2 scoring', () => {
  it('scores a single right value as correct and checks the HER2 qualifier', () => {
    const n = note({ her2_status: { value: 'LOW', qualifier: 'IHC 1+' } });
    const r = scoreNote(n, [cand('her2_status', 'LOW', 'IHC 1+')], READER_SCOPE.rules);
    expect(r.facts).toEqual([
      {
        fact: 'her2_status',
        label: 'VALUE',
        outcome: 'CORRECT',
        predicted: ['LOW'],
        qualifierOk: true,
      },
    ]);
  });

  it('separates flagged conflicts, misses, wrong values and spurious facts', () => {
    const n = note({
      her2_status: { value: 'LOW' },
      er_status: { value: 'POSITIVE' },
      pr_status: { value: 'NEGATIVE' },
    });
    expect(
      outcomes(n, [
        cand('her2_status', 'LOW'),
        cand('her2_status', 'POSITIVE'),
        cand('pr_status', 'POSITIVE'),
        cand('ecog', 1),
      ]),
    ).toEqual({
      her2_status: 'FLAGGED',
      er_status: 'MISSED',
      pr_status: 'WRONG',
      ecog: 'SPURIOUS',
    });
  });

  it('requires a fact that must stay unknown to stay unknown', () => {
    const n = note({ her2_status: { value: null } });
    expect(outcomes(n, [])).toEqual({ her2_status: 'CORRECT_UNKNOWN' });
    expect(outcomes(n, [cand('her2_status', 'NEGATIVE')])).toEqual({ her2_status: 'WRONG' });
  });

  it('requires both values of a real conflict, and never one picked silently', () => {
    const n = note({ er_status: { conflict: ['NEGATIVE', 'POSITIVE'] } });
    expect(outcomes(n, [cand('er_status', 'NEGATIVE'), cand('er_status', 'POSITIVE')])).toEqual({
      er_status: 'CORRECT',
    });
    expect(outcomes(n, [cand('er_status', 'POSITIVE')])).toEqual({ er_status: 'WRONG' });
  });

  it('neither rewards nor penalises leaving out an implied (optional) fact', () => {
    const n = note({ stage: { value: 'IV', optional: true } });
    expect(outcomes(n, [])).toEqual({ stage: 'OPTIONAL' });
    expect(outcomes(n, [cand('stage', 'IV')])).toEqual({ stage: 'OPTIONAL' });
    expect(outcomes(n, [cand('stage', 'IIIB')])).toEqual({ stage: 'WRONG' });
  });
});

describe('E2 runs', () => {
  it('rules-only scores the deterministic lens on every note, with verbatim quotes', async () => {
    const r = await runE2(bench, null);
    const m = r.readers.rules?.metrics;
    expect(Object.keys(r.readers)).toEqual(['rules']);
    expect(m?.measured).toBe(bench.notes.length);
    expect(m?.quoteGrounding).toBe(1);
    expect(m?.facts).toBeGreaterThan(70);
  });

  it('an oracle lens model scores 100% alone, and the app keeps the rules where both answer', async () => {
    const r = await runE2(bench, oracle);
    expect(r.readers.model?.metrics.accuracy).toBe(1);
    expect(r.readers.model?.metrics.wrongValueRate).toBe(0);
    expect(r.readers.model?.metrics.correctUnknownRate).toBe(1);
    const rules = r.readers.rules?.metrics.accuracy ?? 0;
    expect(r.readers.combined?.metrics.accuracy ?? 0).toBeGreaterThanOrEqual(rules);
  });

  it('the app validator drops a model value whose quote is not in the note', async () => {
    const liar = fakeBackend(() => ({
      kind: 'TEXT',
      text: JSON.stringify({ facts: [{ id: 'her2_status', value: 'LOW', quote: 'HER2 IHC 1+' }] }),
    }));
    const r = await runE2({ ...bench, notes: bench.notes.filter((n) => n.id === 'n06') }, liar);
    expect(r.rejectedByValidator).toBe(1);
    expect(r.readers.model?.metrics.wrong).toBe(0);
  });

  it('plans one lens call per note and stops at the cost cap', async () => {
    expect(planE2(bench)).toHaveLength(bench.notes.length);
    const meter = new CallMeter(oracle, { maxCalls: 10 });
    const r = await runE2(bench, meter);
    expect(meter.calls).toBe(10);
    expect(r.readers.model?.metrics.complete).toBe(false);
    expect(r.readers.model?.metrics.measured).toBe(10);
    expect(r.readers.rules?.metrics.complete).toBe(true);
  });
});
