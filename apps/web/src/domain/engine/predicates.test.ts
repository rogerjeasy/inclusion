import { listFixtures, loadFixture, loadPersona } from '@inclusion/conformance';
import { parseIsoDate } from './dates';
import { evaluate } from './predicates';
import { screen } from './screen';
import type { CriteriaProgram, Facts, Predicate, Truth } from './types';

const now = parseIsoDate('2026-11-20') ?? { y: 2026, m: 11, d: 20 };
const trials = listFixtures().map((f) => loadFixture(f) as CriteriaProgram);
const personas = ['rosa', 'daniel', 'mei'].map((p) => loadPersona(p).facts as unknown as Facts);

/** A leaf with a fixed truth value: age_years against a threshold. */
const leaf = (t: Truth): Predicate =>
  t === 'UNKNOWN'
    ? { op: 'gte', fact: 'lvef_percent', value: 50 }
    : { op: 'gte', fact: 'age_years', value: t === 'TRUE' ? 18 : 99 };
const facts: Facts = { age_years: { value: 50 } };

describe('Kleene composition', () => {
  const values: Truth[] = ['TRUE', 'FALSE', 'UNKNOWN'];
  const and = (a: Truth, b: Truth): Truth =>
    a === 'FALSE' || b === 'FALSE'
      ? 'FALSE'
      : a === 'UNKNOWN' || b === 'UNKNOWN'
        ? 'UNKNOWN'
        : 'TRUE';
  const or = (a: Truth, b: Truth): Truth =>
    a === 'TRUE' || b === 'TRUE'
      ? 'TRUE'
      : a === 'UNKNOWN' || b === 'UNKNOWN'
        ? 'UNKNOWN'
        : 'FALSE';

  it.each(values.flatMap((a) => values.map((b) => [a, b] as const)))(
    'all/any of %s and %s',
    (a, b) => {
      expect(evaluate({ op: 'all', args: [leaf(a), leaf(b)] }, facts, now).truth).toBe(and(a, b));
      expect(evaluate({ op: 'any', args: [leaf(a), leaf(b)] }, facts, now).truth).toBe(or(a, b));
    },
  );

  it('reports the unknown facts only when the result is unknown', () => {
    const decided = evaluate({ op: 'any', args: [leaf('TRUE'), leaf('UNKNOWN')] }, facts, now);
    expect(decided).toMatchObject({
      truth: 'TRUE',
      unknownFacts: [],
      facts: ['age_years', 'lvef_percent'],
    });
    const open = evaluate({ op: 'all', args: [leaf('TRUE'), leaf('UNKNOWN')] }, facts, now);
    expect(open).toMatchObject({
      truth: 'UNKNOWN',
      unknownFacts: ['lvef_percent'],
      reasons: ['FACT_MISSING'],
    });
  });
});

describe('malformed predicates fail closed to UNKNOWN', () => {
  const bad: unknown[] = [
    { op: 'gte', fact: 'shoe_size', value: 9 },
    { op: 'gte', fact: 'her2_status', value: 1 },
    { op: 'eq', fact: 'age_years', value: '54' },
    { op: 'in', fact: 'her2_status', value: ['LOW', 'PURPLE'] },
    { op: 'in', fact: 'her2_status', value: [] },
    { op: 'exists', fact: 'age_years', value: ['X'] },
    { op: 'exists', fact: 'conditions', value: ['NOT_A_CONDITION'] },
    { op: 'elapsedAtLeast', fact: 'age_years', value: { days: 1 } },
    { op: 'elapsedAtLeast', fact: 'diagnosis_date', value: { days: 1, months: 1 } },
    { op: 'withinMonths', fact: 'diagnosis_date', value: -1 },
    { op: 'between', fact: 'age_years', value: { min: 1 } },
    { op: 'all', args: [] },
    { op: 'not', args: [] },
  ];
  it.each(bad.map((p) => [JSON.stringify(p), p]))('%s', (_label, p) => {
    const e = evaluate(
      p as Predicate,
      {
        age_years: { value: 54 },
        her2_status: { value: 'LOW' },
        diagnosis_date: { value: '2026-01-01' },
      },
      now,
    );
    expect(e.truth).toBe('UNKNOWN');
    expect(e.reasons).toContain('PREDICATE_INVALID');
  });
});

describe('the rule that protects patients (§9.1)', () => {
  it('never fails a criterion of any fixture trial when nothing is known', () => {
    const results = screen({ facts: {}, trials, profile: null, verdicts: {}, now: '2026-11-20' });
    for (const t of results.trials) expect(t.reasons, t.nctId).toEqual([]);
  });

  it('never turns a criterion into FAIL when a fact is removed (every persona, trial and fact)', () => {
    for (const persona of personas) {
      const before = screen({
        facts: persona,
        trials,
        profile: null,
        verdicts: {},
        now: '2026-11-20',
      });
      const failsBefore = new Map(before.trials.map((t) => [t.nctId, new Set(t.reasons)]));
      for (const fact of Object.keys(persona)) {
        const rest: Facts = Object.fromEntries(Object.entries(persona).filter(([k]) => k !== fact));
        const after = screen({
          facts: rest,
          trials,
          profile: null,
          verdicts: {},
          now: '2026-11-20',
        });
        for (const t of after.trials) {
          // A trial excluded before (another cancer type) has nothing to compare against.
          const allowed = failsBefore.get(t.nctId);
          if (!allowed) continue;
          for (const r of t.reasons)
            expect(allowed.has(r), `${t.nctId} ${r} after removing ${fact}`).toBe(true);
        }
      }
    }
  });

  it('never proves absence on an unconfirmed list', () => {
    const p: Predicate = { op: 'absent', fact: 'conditions', value: ['HIV'] };
    expect(evaluate(p, { conditions: { value: [] } }, now).truth).toBe('UNKNOWN');
    expect(evaluate(p, { conditions: { value: [], complete: false } }, now).truth).toBe('UNKNOWN');
    expect(evaluate(p, { conditions: { value: [], complete: true } }, now).truth).toBe('TRUE');
    expect(evaluate(p, { conditions: { value: ['HIV'] } }, now).truth).toBe('FALSE');
  });

  it('treats a lab without a date, from the future or past its freshness window as unknown', () => {
    const p: Predicate = { op: 'gte', fact: 'anc', value: 1.5 };
    expect(evaluate(p, { anc: { value: 2 } }, now).reasons).toEqual(['FACT_UNDATED']);
    expect(evaluate(p, { anc: { value: 2, observedAt: '2026-12-01' } }, now).reasons).toEqual([
      'FACT_INVALID',
    ]);
    expect(evaluate(p, { anc: { value: 2, observedAt: '2026-08-19' } }, now).reasons).toEqual([
      'FACT_STALE',
    ]);
    expect(evaluate(p, { anc: { value: 2, observedAt: '2026-08-20' } }, now).truth).toBe('TRUE');
  });

  it('applies set implications: a platinum drug counts as chemotherapy', () => {
    const p: Predicate = { op: 'exists', fact: 'prior_therapy_classes', value: ['CHEMOTHERAPY'] };
    expect(evaluate(p, { prior_therapy_classes: { value: ['PLATINUM'] } }, now).truth).toBe('TRUE');
  });
});
