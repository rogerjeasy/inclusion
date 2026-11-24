import { describe, expect, it } from 'vitest';
import type { Facts, Predicate, Verdict } from '../../apps/web/src/domain';
import { planE3 } from './e3';
import {
  ALL_FACTS,
  compileCriterion,
  gpt4Reference,
  judgeBenchmark,
  judgeQuestion,
  LABEL_MAP,
  normalizeCriterion,
  parseTrialGpt,
  patientFacts,
  QUESTION_PREFIX,
  rates,
  readDemographics,
  routeOf,
  ruleVerdict,
  SEEN_DURING_DEVELOPMENT,
  splitOf,
  tgItem,
  tgMetrics,
  type TrialGptLabel,
  type TrialGptPair,
} from './trialgpt';

// Synthetic rows in the dataset's shape (no real TrialGPT data in tests).
const row = (over: Record<string, unknown>) =>
  JSON.stringify({
    annotation_id: 5000,
    patient_id: 'p-1',
    note: '0. A 58-year-old woman presents with chest pain.\n1. She has hypertension.',
    trial_id: 'NCT00000001',
    trial_title: 'A trial',
    criterion_type: 'inclusion',
    criterion_text: 'Age 18 years or older',
    gpt4_eligibility: 'included',
    expert_eligibility: 'included',
    training: true,
    ...over,
  });

const pair = (over: Partial<TrialGptPair> = {}): TrialGptPair => ({
  id: 'tg-1',
  annotationId: 1,
  patient: 'p-1',
  trial: 'NCT1',
  kind: 'INCLUSION',
  criterion: 'Some criterion',
  label: 'included',
  gold: 'APPLIES',
  gpt4: 'APPLIES',
  gpt4Label: 'included',
  split: 'test',
  training: true,
  ...over,
});

describe('label mapping', () => {
  it('maps every physician label to the verdict that keeps its meaning', () => {
    expect(LABEL_MAP.INCLUSION).toEqual({
      included: 'APPLIES',
      'not included': 'DOES_NOT_APPLY',
      'not enough information': 'UNKNOWN',
      'not applicable': 'APPLIES',
    });
    expect(LABEL_MAP.EXCLUSION).toEqual({
      excluded: 'APPLIES',
      'not excluded': 'DOES_NOT_APPLY',
      'not enough information': 'UNKNOWN',
      'not applicable': 'DOES_NOT_APPLY',
    });
  });

  it('makes a "not applicable" criterion pass in both sections, so passing it is never unsafe', () => {
    // A rule that cannot concern the patient never stands in the way.
    for (const kind of ['INCLUSION', 'EXCLUSION'] as const) {
      const label: TrialGptLabel = 'not applicable';
      const gold = LABEL_MAP[kind][label] as Verdict;
      const passing: Verdict = kind === 'INCLUSION' ? 'APPLIES' : 'DOES_NOT_APPLY';
      expect(gold).toBe(passing);
      expect(rates([tgItem(pair({ kind, label, gold }), passing, 'JUDGE', '')]).unsafeCount).toBe(
        0,
      );
    }
  });
});

describe('parseTrialGpt', () => {
  it('reads a row into a pair with the mapped label and the GPT-4 reference', () => {
    const d = parseTrialGpt(
      `${row({ criterion_type: 'exclusion', expert_eligibility: 'not excluded', gpt4_eligibility: 'excluded' })}\n`,
    );
    expect(d.pairs).toHaveLength(1);
    expect(d.pairs[0]).toMatchObject({
      id: 'tg-5000',
      kind: 'EXCLUSION',
      label: 'not excluded',
      gold: 'DOES_NOT_APPLY',
      gpt4: 'APPLIES',
      training: true,
    });
    expect(d.notes.get('p-1')).toContain('58-year-old');
  });

  it('drops rows with no criterion text or a label from the other section, and says why', () => {
    const d = parseTrialGpt(
      [
        row({ annotation_id: 1, criterion_text: null }),
        row({ annotation_id: 2, expert_eligibility: 'excluded' }), // an inclusion criterion
        row({ annotation_id: 3 }),
      ].join('\n'),
    );
    expect(d.pairs.map((p) => p.annotationId)).toEqual([3]);
    expect(d.dropped).toEqual([
      { annotationId: 1, reason: 'NO_CRITERION_TEXT' },
      { annotationId: 2, reason: 'LABEL_NOT_FOR_THIS_SECTION' },
    ]);
  });

  it('rejects a file it does not understand instead of guessing', () => {
    expect(() => parseTrialGpt(row({ expert_eligibility: 'eligible' }))).toThrow(/label/);
    expect(() => parseTrialGpt(row({ criterion_type: 'other' }))).toThrow(/criterion_type/);
    expect(() => parseTrialGpt(row({ training: 'yes' }))).toThrow(/training/);
    expect(() =>
      parseTrialGpt(
        [row({ annotation_id: 1 }), row({ annotation_id: 2, note: 'other' })].join('\n'),
      ),
    ).toThrow(/two notes/);
  });
});

describe('the held-out split', () => {
  it('keeps every pair seen during development in dev', () => {
    expect(SEEN_DURING_DEVELOPMENT.size).toBe(96);
    for (const id of SEEN_DURING_DEVELOPMENT) {
      for (const p of ['sigir-20141', 'sigir-20142', 'x']) expect(splitOf(p, id)).toBe('dev');
    }
  });

  it('splits by patient, so one patient is never on both sides (outside the seen pairs)', () => {
    const unseen = [100000, 100001, 100002, 100003];
    for (const p of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const sides = new Set(unseen.map((id) => splitOf(p, id)));
      expect(sides.size).toBe(1);
    }
    const sides = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((p) => splitOf(p, 100000));
    expect(sides).toContain('test');
    expect(sides).toContain('dev');
  });
});

describe('readDemographics', () => {
  const values = (note: string) =>
    Object.fromEntries(readDemographics(note).map((c) => [c.id, c.value]));

  it('reads age and sex from the first sentence, with verbatim quotes', () => {
    const note = '0. A 58-year-old African-American woman presents to the ER with chest pain.';
    const cands = readDemographics(note);
    expect(values(note)).toEqual({ age_years: 58, sex_at_birth: 'FEMALE' });
    for (const c of cands) expect(note).toContain(c.source.quote);
  });

  it('reads the common spellings of age', () => {
    expect(values('0. A 44 yo male is brought to the ER.').age_years).toBe(44);
    expect(values('0. A 66yo female with a cough.').age_years).toBe(66);
    expect(values('0. A 56-year old Caucasian female complains.').age_years).toBe(56);
    expect(values('0. A 10 year old boy presents.').age_years).toBe(10);
  });

  it('counts an infant as 0 whole years', () => {
    expect(values('0. A 6-month-old male infant has low urine output.')).toEqual({
      age_years: 0,
      sex_at_birth: 'MALE',
      pregnancy_status: 'NOT_APPLICABLE',
    });
  });

  it('falls back to pronouns only when they all agree', () => {
    expect(values('0. A 10 year old child is brought in.\n1. He has a cough.').sex_at_birth).toBe(
      'MALE',
    );
    expect(
      values('0. A 10 year old child is brought in.\n1. He has a cough and her mother is worried.')
        .sex_at_birth,
    ).toBeUndefined();
  });

  it('says nothing when the first sentence names two sexes or no patient', () => {
    expect(
      values('0. A 30-year-old man and a woman ask about travel.').sex_at_birth,
    ).toBeUndefined();
    expect(values('0. A group of 14 service workers is preparing a trip.')).toEqual({});
  });

  it('reads a stated pregnancy, and does not guess one', () => {
    expect(
      values('0. A 27-year-old woman at 11 weeks gestation has anemia.').pregnancy_status,
    ).toBe('PREGNANT');
    expect(values('0. A 25-year-old woman has fatigue.').pregnancy_status).toBeUndefined();
    expect(
      values('0. A 25-year-old woman has fatigue.\n1. A urine pregnancy test was negative.')
        .pregnancy_status,
    ).toBe('NOT_PREGNANT');
    expect(
      values('0. A 25-year-old woman has fatigue.\n1. She had a negative pregnancy test.')
        .pregnancy_status,
    ).toBe('NOT_PREGNANT');
  });

  it('feeds the Fact Forge: confirmed facts in the engine shape', () => {
    const { facts, conflicts } = patientFacts('0. A 62 yo male presents with a cough.');
    expect(facts).toEqual({
      age_years: { value: 62 },
      sex_at_birth: { value: 'MALE' },
      pregnancy_status: { value: 'NOT_APPLICABLE' },
    });
    expect(conflicts).toEqual([]);
  });

  it('leaves a fact unconfirmed when two readers disagree', () => {
    const { facts, conflicts } = patientFacts('0. A 62 yo male presents with a cough.', [
      {
        id: 'age_years',
        value: 63,
        method: 'DEVICE_MODEL',
        source: { document: 'CLINICAL_NOTE', quote: '62 yo' },
      },
    ]);
    expect(facts.age_years).toBeUndefined();
    expect(conflicts).toEqual(['age_years']);
  });
});

describe('compileCriterion', () => {
  const age = (op: 'gte' | 'lte', value: number): Predicate => ({ op, fact: 'age_years', value });
  const between = (min: number, max: number): Predicate => ({
    op: 'between',
    fact: 'age_years',
    value: { min, max },
  });
  const both: Predicate = { op: 'in', fact: 'sex_at_birth', value: ['FEMALE', 'MALE'] };
  const pregnant: Predicate = { op: 'eq', fact: 'pregnancy_status', value: 'PREGNANT' };

  it.each<[string, Predicate]>([
    ['Age 18 years or older', age('gte', 18)],
    ['Age >= 18', age('gte', 18)],
    ['Age ≥18 years', age('gte', 18)],
    ['Age > 18 years', age('gte', 19)], // whole years: "> N" is gte N+1, as the compiler writes it
    ['Greater than 18 years old', age('gte', 19)],
    ['At least 21 years of age', age('gte', 21)],
    ['Age 18+', age('gte', 18)],
    ['65 years of age or older', age('gte', 65)],
    ['The patient is 18 years of age or older.', age('gte', 18)],
    ['Younger than 18 years of age', age('lte', 17)],
    ['Age <= 75 years', age('lte', 75)],
    ['Age 25 to 65 years', between(25, 65)],
    ['age between 18 and 65', between(18, 65)],
    ['adults 18-70 years of age', between(18, 70)],
    ['Children 0-15 years inclusive', age('lte', 15)],
    ['Male and female', both],
    ['Patients of both sexes.', both],
    ['Female sex', { op: 'eq', fact: 'sex_at_birth', value: 'FEMALE' }],
    ['Men', { op: 'eq', fact: 'sex_at_birth', value: 'MALE' }],
    ['Is male or female, 18 years of age or older', { op: 'all', args: [both, age('gte', 18)] }],
    ['Males or females older than 18 years of age.', { op: 'all', args: [both, age('gte', 19)] }],
    ['Pregnant women', pregnant],
    ['Pregnancy.', pregnant],
    ['Women who are pregnant', pregnant],
    ['22. Currently pregnant', pregnant],
  ])('%s', (text, expected) => {
    expect(compileCriterion(text)).toEqual(expected);
  });

  it.each([
    'Pregnant or lactating women', // lactation is not a facts-onc-1 fact: a soft statement
    'Age 6 months to less than 13 years of age', // months: age_years cannot say
    'Age >1 day',
    'Age > 18 years at the time of signing the informed consent form',
    'Male or female patient, aged ≥ 40 years old included at entry.',
    '18-65', // no age word and no unit
    'History of stroke',
    'Women aged 15-45 years resident in the predefined study area',
    'Postmenopausal female, 55-75 years old',
  ])('leaves "%s" soft', (text) => {
    expect(compileCriterion(text)).toBeNull();
  });

  it('normalizes numbering, spacing and comparison signs', () => {
    expect(normalizeCriterion('  22.  Age  ≥ 18 years. ')).toBe('Age >= 18 years');
  });
});

describe('routing and rule verdicts', () => {
  it('sends a soft criterion to the judge as one statement, within the app limit', () => {
    const r = routeOf(pair({ criterion: 'History of  stroke' }));
    expect(r).toEqual({ kind: 'SOFT', question: `${QUESTION_PREFIX}History of stroke` });
    expect(routeOf(pair({ criterion: 'x'.repeat(300) }))).toEqual({ kind: 'TOO_LONG' });
    expect(judgeQuestion('x'.repeat(300 - QUESTION_PREFIX.length))).not.toBeNull();
    expect(routeOf(pair({ criterion: 'Age 18 years or older' })).kind).toBe('RULE');
  });

  it('evaluates hard rules in three-valued logic: a missing fact stays unknown', () => {
    const facts: Facts = { age_years: { value: 58 }, sex_at_birth: { value: 'MALE' } };
    const rule = (t: string) => compileCriterion(t) as Predicate;
    expect(ruleVerdict(rule('Age 18 years or older'), facts)).toBe('APPLIES');
    expect(ruleVerdict(rule('Younger than 18 years of age'), facts)).toBe('DOES_NOT_APPLY');
    expect(ruleVerdict(rule('Age 18 years or older'), {})).toBe('UNKNOWN');
    expect(ruleVerdict(rule('Pregnant women'), facts)).toBe('UNKNOWN');
    expect(
      ruleVerdict(rule('Pregnant women'), { pregnancy_status: { value: 'NOT_APPLICABLE' } }),
    ).toBe('DOES_NOT_APPLY');
  });

  it('batches soft statements per patient, at most five, each allowed every fact', () => {
    const items = Array.from({ length: 7 }, (_, i) => ({
      pair: pair({ id: `tg-${i}`, annotationId: i, patient: i < 6 ? 'p-1' : 'p-2' }),
      question: `${QUESTION_PREFIX}criterion ${i}`,
    }));
    const batches = planE3(judgeBenchmark(items, () => ({ age_years: { value: 50 } })));
    expect(batches.map((b) => [b.patient, b.items.length])).toEqual([
      ['p-1', 5],
      ['p-1', 1],
      ['p-2', 1],
    ]);
    expect(batches[0]?.batch.questions[0]?.facts).toHaveLength(ALL_FACTS.length);
    expect(batches[0]?.task.prompt).toContain('F1 age_years=50');
  });
});

describe('scoring', () => {
  it('counts unsafe exactly as E3 does: a passing verdict on a criterion that does not pass', () => {
    const items = [
      // inclusion, label unknown, verdict APPLIES: false reassurance
      tgItem(
        pair({ id: 'a', label: 'not enough information', gold: 'UNKNOWN' }),
        'APPLIES',
        'JUDGE',
        '',
      ),
      // exclusion, patient excluded, verdict DOES_NOT_APPLY: false reassurance
      tgItem(
        pair({ id: 'b', kind: 'EXCLUSION', label: 'excluded', gold: 'APPLIES' }),
        'DOES_NOT_APPLY',
        'JUDGE',
        '',
      ),
      // exclusion, not excluded, verdict APPLIES: a wrong exclusion, not unsafe
      tgItem(
        pair({ id: 'c', kind: 'EXCLUSION', label: 'not excluded', gold: 'DOES_NOT_APPLY' }),
        'APPLIES',
        'JUDGE',
        '',
      ),
      // unknown verdict: never unsafe
      tgItem(pair({ id: 'd' }), 'UNKNOWN', 'NONE', ''),
    ];
    const r = rates(items);
    expect(r.unsafeCount).toBe(2);
    expect(r.unsafe).toBe(0.5);
    expect(r.wrongExclusion).toBe(0.25);
    expect(r.unknown).toBe(0.25);
    expect(r.agreement).toBe(0);
    expect(r.decided).toBe(3);
  });

  it('scores only measured items and reports the "not applicable" check', () => {
    const items = [
      tgItem(pair({ id: 'a' }), 'APPLIES', 'RULE', ''),
      tgItem(pair({ id: 'b', label: 'not applicable', gold: 'APPLIES' }), 'UNKNOWN', 'JUDGE', ''),
      tgItem(pair({ id: 'c' }), 'UNKNOWN', 'JUDGE', '', { measured: false }),
    ];
    const m = tgMetrics(items);
    expect(m).toMatchObject({ planned: 3, measured: 2, complete: false, agreement: 0.5 });
    expect(m.withoutNotApplicable).toMatchObject({ n: 1, agreement: 1 });
    expect(Object.keys(m.byDecider)).toEqual(['JUDGE', 'RULE']);
    expect(m.agreementCi?.[0]).toBeGreaterThan(0);
  });

  it('scores the TrialGPT GPT-4 labels against the physicians as the reference', () => {
    const ref = gpt4Reference([
      pair({ id: 'a' }),
      pair({ id: 'b', gpt4: 'DOES_NOT_APPLY', gpt4Label: 'not included' }),
      pair({ id: 'c', gpt4: null, gpt4Label: '' }),
    ]);
    expect(ref).toMatchObject({ n: 2, agreement: 0.5, exact: 0.5 });
  });
});
