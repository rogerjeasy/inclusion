import { normalizeText, registryText } from '@inclusion/trials';
import { describe, expect, it } from 'vitest';
import { factDef } from '../../apps/web/src/domain';
import { E1_BENCHMARK as bench } from './benchmarks';
import {
  agreement,
  equivalent,
  planE1,
  probeValues,
  runE1,
  type CompilerTrial,
  type Rule,
} from './e1';
import { CallMeter, fakeBackend, type ModelBackend, type ModelTask } from './model';

const I = (fact: string, op: string, value: unknown): Rule => ({
  kind: 'INCLUSION',
  fact,
  op,
  value,
});
const E = (fact: string, op: string, value: unknown): Rule => ({
  kind: 'EXCLUSION',
  fact,
  op,
  value,
});

/** A rule's value as the compiler's model writes it (always a string). */
function valueString(r: Rule): string {
  const v = r.value;
  if (Array.isArray(v)) return v.join(',');
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, number>;
    if ('min' in o) return `${o.min},${o.max}`;
    if ('days' in o) return `${o.days} days`;
    return `${o.months} months`;
  }
  return String(v);
}

const trialOf = (task: ModelTask): CompilerTrial => {
  const t = bench.trials.find((x) => x.study.nctId === task.refs[0]);
  if (!t) throw new Error(task.id);
  return t;
};

/** The ideal compiler: every required hard rule, a question for every soft criterion, nothing else. */
function idealOutput(t: CompilerTrial, extraHard: Rule[] = []) {
  const hard = [
    ...t.criteria.flatMap((c) =>
      c.label === 'hard' ? (c.alternatives?.[0] ?? []).map((r) => ({ r, span: c.anchor })) : [],
    ),
    ...extraHard.map((r) => ({ r, span: t.criteria[0]?.anchor ?? '' })),
  ].map(({ r, span }) => ({
    kind: r.kind,
    fact: r.fact,
    op: r.op,
    value: valueString(r),
    key: true,
    rescreened: false,
    span,
  }));
  const soft = t.criteria
    .filter((c) => c.label === 'soft')
    .map((c) => ({
      kind: 'INCLUSION',
      key: true,
      question: `The patient meets this criterion: ${c.anchor}`.slice(0, 200),
      plainQuestion: 'Does this apply to you?',
      facts: c.trapFacts?.length ? [...c.trapFacts] : ['age_years'],
      span: c.anchor,
    }));
  const scope = t.study.conditions.some((c) => /lung/i.test(c)) ? ['NSCLC'] : ['BREAST'];
  return { scope, plainSummary: 'A synthetic study.', hard, soft, burden: [] };
}

const ideal: ModelBackend = fakeBackend((task) => ({
  kind: 'TEXT',
  text: JSON.stringify(idealOutput(trialOf(task))),
}));

describe('compiler-e1-v1 benchmark', () => {
  it('has eight records with every anchor verbatim in the registry text', () => {
    expect(bench.trials.length).toBeGreaterThanOrEqual(8);
    for (const t of bench.trials) {
      const text = normalizeText(registryText(t.study));
      for (const c of t.criteria)
        expect(text, `${t.study.nctId}: ${c.anchor}`).toContain(normalizeText(c.anchor));
    }
  });

  it('writes every labelled rule as a valid predicate on a facts-onc-1 fact', () => {
    for (const t of bench.trials)
      for (const c of t.criteria) {
        expect(['hard', 'soft', 'either', 'omit']).toContain(c.label);
        if (c.label === 'hard') expect(c.alternatives?.length, c.anchor).toBeGreaterThan(0);
        for (const r of [...(c.alternatives ?? []).flat(), ...(c.safeHard ?? [])]) {
          expect(factDef(r.fact), `${c.anchor}: ${r.fact}`).toBeDefined();
          // A well-formed rule is equivalent to itself and decides at least one value.
          expect(equivalent(r, r)).toBe(true);
        }
        for (const f of c.trapFacts ?? []) expect(factDef(f), f).toBeDefined();
      }
  });

  it('has enough hard criteria, questions and traps to measure each metric', () => {
    const crit = bench.trials.flatMap((t) => t.criteria);
    expect(crit.filter((c) => c.label === 'hard').length).toBeGreaterThanOrEqual(30);
    expect(crit.filter((c) => c.label === 'soft').length).toBeGreaterThanOrEqual(20);
    expect(crit.filter((c) => (c.trapFacts ?? []).length > 0).length).toBeGreaterThanOrEqual(15);
    expect(crit.filter((c) => c.label === 'omit').length).toBeGreaterThanOrEqual(3);
  });
});

describe('rule equivalence', () => {
  it('treats different spellings of one rule as the same rule', () => {
    expect(equivalent(I('ecog', 'in', [0, 1]), I('ecog', 'lte', 1))).toBe(true);
    expect(equivalent(I('ecog', 'lte', 1), E('ecog', 'gte', 2))).toBe(true);
    expect(equivalent(I('ecog', 'lte', 1), I('ecog', 'lte', 2))).toBe(false);
    expect(
      equivalent(I('age_years', 'between', { min: 18, max: 75 }), I('age_years', 'gte', 18)),
    ).toBe(false);
    expect(
      equivalent(I('her2_status', 'in', ['NEGATIVE', 'LOW']), E('her2_status', 'eq', 'POSITIVE')),
    ).toBe(true);
    expect(equivalent(I('anc', 'gte', 1.5), E('anc', 'lte', 1.4))).toBe(false);
  });

  it('compares washouts day by day', () => {
    const excl21 = E('last_chemotherapy_date', 'elapsedAtMost', { days: 21 });
    expect(equivalent(excl21, I('last_chemotherapy_date', 'elapsedAtLeast', { days: 22 }))).toBe(
      true,
    );
    expect(equivalent(excl21, I('last_chemotherapy_date', 'elapsedAtLeast', { days: 21 }))).toBe(
      false,
    );
    expect(
      equivalent(
        I('last_chemotherapy_date', 'elapsedAtLeast', { days: 28 }),
        I('last_chemotherapy_date', 'elapsedAtLeast', { months: 1 }),
      ),
    ).toBe(false);
  });

  it('respects set implications and complete lists', () => {
    // PLATINUM implies CHEMOTHERAPY, so listing both is the same rule as listing the class.
    expect(
      equivalent(
        I('prior_therapy_classes', 'exists', ['CHEMOTHERAPY']),
        I('prior_therapy_classes', 'exists', ['CHEMOTHERAPY', 'PLATINUM']),
      ),
    ).toBe(true);
    // The class alone does not imply a member: a list holding only ANTI_HER2 tells them apart.
    expect(
      equivalent(
        I('prior_therapy_classes', 'exists', ['ANTI_HER2']),
        I('prior_therapy_classes', 'exists', ['ANTI_HER2_ANTIBODY', 'ANTI_HER2_TKI']),
      ),
    ).toBe(false);
    expect(
      equivalent(
        E('prior_therapy_classes', 'exists', ['SERD']),
        I('prior_therapy_classes', 'absent', ['SERD']),
      ),
    ).toBe(true);
    expect(probeValues('prior_therapy_classes', [])).toContainEqual([]);
  });

  it('measures double-compile agreement over equivalent rules', () => {
    expect(agreement([I('ecog', 'in', [0, 1])], [I('ecog', 'lte', 1)])).toBe(1);
    expect(
      agreement([I('ecog', 'in', [0, 1])], [I('ecog', 'lte', 1), I('age_years', 'gte', 18)]),
    ).toBeCloseTo(2 / 3);
    expect(agreement([], [])).toBeNull();
  });
});

describe('E1 runs', () => {
  it('the ideal compiler scores 100% on every metric through parse, assemble and the gates', async () => {
    const r = await runE1(bench, ideal);
    const m = r.metrics;
    expect(m.validRate).toBe(1);
    expect(m.schemaRate).toBe(1);
    expect(m.hardRecall).toBe(1);
    expect(m.hardPrecision).toBe(1);
    expect(m.spanGrounding).toBe(1);
    expect(m.softCoverage).toBe(1);
    expect(m.trapHandling).toBe(1);
    expect(m.omitted).toBe(1);
  });

  it('catches a compiler that falls for the LVEF trap', async () => {
    const trap = fakeBackend((task) => {
      const t = trialOf(task);
      const extra = t.study.nctId === 'NCT99500002' ? [I('lvef_percent', 'gte', 50)] : [];
      return { kind: 'TEXT', text: JSON.stringify(idealOutput(t, extra)) };
    });
    const r = await runE1(bench, trap);
    expect(r.metrics.hardPrecision).toBeLessThan(1);
    expect(r.metrics.trapHandling).toBeLessThan(1);
    const t2 = r.trials.find((t) => t.nctId === 'NCT99500002');
    expect(t2?.falsePositives).toEqual([I('lvef_percent', 'gte', 50)]);
  });

  it('counts a reply that is not JSON as a failed compile', async () => {
    const r = await runE1(
      bench,
      fakeBackend(() => ({ kind: 'TEXT', text: 'sorry' })),
    );
    expect(r.metrics.validRate).toBe(0);
    expect(r.metrics.hardRecall).toBe(0);
    expect(r.metrics.hardPrecision).toBeNull();
  });

  it('runs two passes for double-compile agreement, and dry runs count the calls', async () => {
    expect(planE1(bench, 2)).toHaveLength(bench.trials.length * 2);
    const twice = await runE1(bench, ideal, { passes: 2 });
    expect(twice.metrics.doubleCompileAgreement).toBe(1);
    const meter = new CallMeter(ideal, { dryRun: true });
    const dry = await runE1(bench, meter, { passes: 2 });
    expect(meter.counts.compile).toBe(bench.trials.length * 2);
    expect(dry.metrics.measured).toBe(0);
  });
});
