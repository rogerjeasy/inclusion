import { settleQuestions, settleSoftQuestion, settleVerdicts } from './settle';
import type { CriteriaProgram, Facts, SoftQuestion, Verdict } from './types';

const NOW = '2026-11-20';
const SEEN = '2026-11-01';

/** Rosa-like confirmed facts, every lab fresh. */
const BASE: Facts = {
  age_years: { value: 47 },
  ecog: { value: 1, observedAt: SEEN },
  anc: { value: 2.1, observedAt: SEEN },
  platelets: { value: 210, observedAt: SEEN },
  hemoglobin: { value: 11.4, observedAt: SEEN },
  creatinine_clearance: { value: 88, observedAt: SEEN },
  estimated_gfr: { value: 70, observedAt: SEEN },
  bilirubin_x_uln: { value: 0.6, observedAt: SEEN },
  ast_x_uln: { value: 0.9, observedAt: SEEN },
  alt_x_uln: { value: 0.8, observedAt: SEEN },
  lvef_percent: { value: 55, observedAt: SEEN },
};

const ALL_FACTS = Object.keys(BASE);

const withFacts = (patch: Record<string, number>): Facts => {
  const out: Record<string, Facts[string]> = { ...BASE };
  for (const [k, v] of Object.entries(patch)) out[k] = { ...BASE[k], value: v };
  return out;
};

const settle = (q: string, patch: Record<string, number> = {}, factIds = ALL_FACTS) =>
  settleSoftQuestion(q, factIds, withFacts(patch), NOW);

const A: Verdict = 'APPLIES';
const D: Verdict = 'DOES_NOT_APPLY';

describe('settleSoftQuestion: the ECOG regression', () => {
  const q =
    'The patient has an ECOG performance status of 0-2, or a Lansky or Karnofsky performance status of at least 50%.';

  it('settles it as APPLIES from ecog = 1, with no model', () => {
    expect(settleSoftQuestion(q, ['ecog'], BASE, NOW)).toBe('APPLIES');
  });

  it('leaves it to the model when ECOG fails and the other side cannot be read', () => {
    expect(settle(q, { ecog: 3 })).toBeNull();
  });

  it('never reads a missing, stale or unlisted fact', () => {
    const noEcog = Object.fromEntries(Object.entries(BASE).filter(([id]) => id !== 'ecog'));
    expect(settleSoftQuestion(q, ['ecog'], noEcog, NOW)).toBeNull();
    const stale: Facts = { ...BASE, ecog: { value: 1, observedAt: '2026-01-01' } };
    expect(settleSoftQuestion(q, ['ecog'], stale, NOW)).toBeNull();
    expect(settleSoftQuestion(q, ['age_years'], BASE, NOW)).toBeNull();
    expect(settleSoftQuestion(q, ['ecog'], BASE, 'not a date')).toBeNull();
  });
});

describe('settleSoftQuestion: ECOG', () => {
  // Expected verdict for ECOG 0, 1, 2, 3, 4.
  const cases: [string, (Verdict | null)[]][] = [
    ['The patient has an ECOG performance status of 0-1.', [A, A, D, D, D]],
    ['The patient has an ECOG performance status of 0 to 2.', [A, A, A, D, D]],
    ['The patient has an ECOG performance status of 0 or 1.', [A, A, D, D, D]],
    ['The patient has an ECOG performance status of 0, 1, or 2.', [A, A, A, D, D]],
    ['The patient has an ECOG performance status ≤ 1.', [A, A, D, D, D]],
    ['The patient has an ECOG performance status of 2 or less.', [A, A, A, D, D]],
    ["The patient's ECOG performance status is 0 or 1.", [A, A, D, D, D]],
    ['ECOG performance status of 0-2.', [A, A, A, D, D]],
    ['The patient has an ECOG/WHO performance status of 0 or 1.', [A, A, D, D, D]],
    ['The patient has an ECOG performance status of 2.', [D, D, A, D, D]],
  ];
  it.each(cases)('%s', (q, expected) => {
    expect([0, 1, 2, 3, 4].map((ecog) => settle(q, { ecog }))).toEqual(expected);
  });
});

describe('settleSoftQuestion: Karnofsky read from ECOG', () => {
  // ECOG 0 → KPS 90–100, 1 → 70–90, 2 → 50–70, 3 → 30–50, 4 → 10–30: settled only when the whole
  // band agrees.
  const cases: [string, (Verdict | null)[]][] = [
    ['The patient has a Karnofsky performance status of at least 70.', [A, A, null, D, D]],
    ['The patient has a Karnofsky Performance Status (KPS) of 60 or higher.', [A, A, null, D, D]],
    ['The patient has a Karnofsky performance status of 80% or greater.', [A, null, D, D, D]],
    ['The patient has a KPS >= 50%.', [A, A, A, null, D]],
    [
      'The patient has a Karnofsky Performance Status >= 70% or ECOG performance status of 0-2.',
      [A, A, A, D, D],
    ],
    [
      'The patient has an ECOG performance status of 0, 1, or 2, or a Karnofsky performance status above 60.',
      [A, A, A, D, D],
    ],
    [
      'The patient has a Lansky performance status of at least 50%.',
      [null, null, null, null, null],
    ],
  ];
  it.each(cases)('%s', (q, expected) => {
    expect([0, 1, 2, 3, 4].map((ecog) => settle(q, { ecog }))).toEqual(expected);
  });
});

describe('settleSoftQuestion: either-or', () => {
  it('a satisfied side settles the sentence; a failed side next to unreadable text does not', () => {
    const q =
      'The patient has an ECOG performance status of 0 or 1, or ECOG 2 considered upon discussion with the Sponsor Medical Monitor.';
    expect([0, 1, 2, 3].map((ecog) => settle(q, { ecog }))).toEqual([A, A, null, null]);
  });

  it('reads "(or …)" as the other side', () => {
    const q =
      'The patient has AST and ALT <= 3 x ULN (or <= 5 x ULN if liver metastases are present).';
    expect(settle(q)).toBe(A);
    expect(settle(q, { ast_x_uln: 4 })).toBeNull();
    expect(settle(q, { ast_x_uln: 6 })).toBeNull();
  });

  it('reads "…, or <= 3 x ULN if …" and "…, or has confirmed Gilbert\'s syndrome"', () => {
    expect(
      settle('The patient has AST <= 1.5 x ULN, or <= 3 x ULN if liver metastases are present.'),
    ).toBe(A);
    expect(
      settle("The patient has serum bilirubin <= 1.5 x ULN, or has confirmed Gilbert's syndrome."),
    ).toBe(A);
    expect(
      settle("The patient has serum bilirubin <= 1.5 x ULN, or has confirmed Gilbert's syndrome.", {
        bilirubin_x_uln: 2,
      }),
    ).toBeNull();
  });

  it('settles a readable second side after an unreadable first side', () => {
    const q = 'The patient has serum creatinine <= 1.5 x ULN or creatinine clearance >= 60 mL/min.';
    expect(settle(q)).toBe(A);
    expect(settle(q, { creatinine_clearance: 50 })).toBeNull();
  });

  it('never splits a value list ("0 or 1 with no deterioration" is not "0, or 1 with …")', () => {
    const q =
      'The patient has an ECOG performance status of 0 or 1 with no deterioration over the previous 2 weeks.';
    expect([0, 1, 3].map((ecog) => settle(q, { ecog }))).toEqual([null, null, null]);
  });

  it('refuses a side that may be stricter or scope over the sentence', () => {
    expect(
      settle(
        'The patient has an ECOG performance status of 0 to 2 (or meets the arm-specific modification).',
      ),
    ).toBeNull();
    expect(
      settle('The patient is at least 18 years old (or at least 20 where required locally).'),
    ).toBeNull();
    expect(
      settle(
        'The patient has an ECOG performance status of 0-1, or 2 for cohort B, and adequate organ function.',
      ),
    ).toBeNull();
  });
});

describe('settleSoftQuestion: labs', () => {
  const cases: [string, Record<string, number>, Verdict | null][] = [
    ['The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.', {}, A],
    ['The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.', { anc: 1.5 }, A],
    ['The patient has an absolute neutrophil count (ANC) >= 1,500/mm3.', { anc: 1.2 }, D],
    ['The patient has ANC > 1.5 x 10^9/L.', { anc: 1.5 }, D],
    ['The patient has ANC ≥ 1.5 × 10⁹/L.', { anc: 1.5 }, A],
    ['The patient has a platelet count >= 100,000/mm3.', {}, A],
    ['The patient has a platelet count >= 100,000/mm3.', { platelets: 80 }, D],
    ['The patient has a platelet count >= 100 x 10^3/µL.', { platelets: 80 }, D],
    ['The patient has a platelet count >= 75,000 cells/mm3 (75 x 10^9/L).', {}, A],
    ['The patient has a platelet count >= 75,000 cells/mm3 (100 x 10^9/L).', {}, null],
    ['The patient has hemoglobin at least 90 g/L (9.0 g/dL).', {}, A],
    ['The patient has hemoglobin at least 90 g/L (9.0 g/dL).', { hemoglobin: 8.5 }, D],
    ['Hemoglobin is >= 9 g/dL.', { hemoglobin: 9 }, A],
    ['Both ALT and AST are <= 3 x ULN.', {}, A],
    ['Both ALT and AST are <= 3 x ULN.', { ast_x_uln: 4 }, D],
    [
      'The patient has serum ALT and AST less than or equal to 5.0 times the upper limit of normal (ULN).',
      {},
      A,
    ],
    ["The patient's AST and ALT are both <= 2.5 x institutional ULN.", {}, A],
    ['The patient has AST (SGOT) <= 2.5 x ULN and ALT (SGPT) <= 2.5 x ULN.', { alt_x_uln: 3 }, D],
    ['The patient has ALT and AST <3 x ULN and total serum bilirubin <1.5 x ULN.', {}, A],
    [
      'The patient has ALT and AST <3 x ULN and total serum bilirubin <1.5 x ULN.',
      { bilirubin_x_uln: 2 },
      D,
    ],
    // "AST or ALT" reads either way, so it is settled only when both agree.
    ['AST or ALT is greater than 3 x institutional ULN.', {}, D],
    ['AST or ALT is greater than 3 x institutional ULN.', { ast_x_uln: 4 }, null],
    ['AST or ALT is greater than 3 x institutional ULN.', { ast_x_uln: 4, alt_x_uln: 5 }, A],
    ["The patient's creatinine clearance is greater than 60 mL/min.", {}, A],
    [
      "The patient's creatinine clearance is greater than 60 mL/min.",
      { creatinine_clearance: 50 },
      D,
    ],
    ['The patient has an estimated GFR >= 30 mL/min/1.73 m².', {}, A],
    ['The patient has an LVEF of at least 50%.', {}, A],
    ['The patient has a left ventricular ejection fraction (LVEF) < 50%.', {}, D],
  ];
  it.each(cases)('%s %j', (q, patch, expected) => {
    expect(settle(q, patch)).toBe(expected);
  });
});

describe('settleSoftQuestion: age', () => {
  const cases: [string, number, Verdict | null][] = [
    ['The patient is at least 18 years old.', 47, A],
    ['The patient is at least 18 years old.', 17, D],
    ['The patient is 18 years of age or older.', 18, A],
    ['The patient is 18 to 65 years old.', 65, A],
    ['The patient is 18 to 65 years old.', 70, D],
    ['The patient is between 18 and 75 years of age.', 47, A],
    ['The patient is younger than 18 years old.', 17, A],
    // Completed years: at 18 the patient may or may not be older than 18.
    ['The patient is older than 18 years.', 18, null],
    ['The patient is older than 18 years.', 19, A],
    ['The patient is older than 18 years.', 17, D],
    [
      'The patient is at least 18 years of age, or 12 to 17 years of age with Safety Review Committee approval.',
      47,
      A,
    ],
    [
      'The patient is at least 18 years of age, or 12 to 17 years of age with Safety Review Committee approval.',
      10,
      null,
    ],
  ];
  it.each(cases)('%s (age %i)', (q, age, expected) => {
    expect(settle(q, { age_years: age })).toBe(expected);
  });
});

describe('settleSoftQuestion: left to the model', () => {
  const open = [
    // Qualifiers.
    'The patient has an ANC > 1000/mm^3 (1.0 x 10^9/L) without the support of filgrastim.',
    'The patient has a hemoglobin level > 8.0 g/dL (transfusion allowed).',
    'Hemoglobin is at least 9.0 g/dL without a blood transfusion in the past 7 days.',
    'The patient has a platelet count >= 100 x 10^9/L without platelet transfusion.',
    'The patient has a leukocyte count of at least 3,000/mcL within 14 days of enrollment.',
    'The patient has AST and ALT levels <= 2.5x the institutional upper limit of normal for age.',
    'The patient has an estimated GFR of at least 50 mL/min by the CKD-EPI equation.',
    'The patient has adequate organ function as defined in the protocol.',
    // Conditions.
    'The patient has an ECOG performance status of 0-2 (if age >= 16) or a Lansky score of >= 50% (if age < 16).',
    'If enrolling in the ET Combination arms, the patient has an ECOG performance status of 0 or 1.',
    'The patient has an ECOG Performance Status of 0 to 1 for Part A, or 0 to 2 for Parts B and C.',
    'The patient is aged >= 18 years (>= 20 years in Japan, >= 19 years in South Korea).',
    // Units that do not map exactly, or measures the catalog does not hold.
    'The patient has total bilirubin <= 2.0 mg/dL.',
    'The patient has hemoglobin >= 5.6 mmol/L.',
    'Creatinine clearance is > 50 mL/min/1.73 m2.',
    'The patient has an estimated glomerular filtration rate (eGFR) >= 30 mL/min.',
    'The patient has a white blood cell (WBC) count >= 2500/mm^3.',
    'The patient has a platelet count >= 100,000.',
    'The patient has a creatinine clearance or estimated GFR of at least 60 mL/min.',
    // Conjunctions with something no template reads.
    'The patient has an ECOG performance status of 0 or 1 and a life expectancy of at least 12 weeks.',
    // Negations, and sentences that only look numeric.
    'The patient does not have an ECOG performance status of 3 or 4.',
    'The patient is a woman aged 18 years or older.',
    'The patient was between 40 and 85 years old at diagnosis.',
    'The patient weighs at least 35 kg (about 77 lbs).',
    'The patient has had cancer for at least 5 years.',
    'Does the patient have adequate cardiac function (LVEF of 50% or more)?',
  ];
  it.each(open)('%s', (q) => {
    for (const ecog of [0, 1, 3]) expect(settle(q, { ecog })).toBeNull();
  });
});

describe('settleQuestions / settleVerdicts', () => {
  const soft = (qhash: string, question: string, facts: string[]): SoftQuestion => ({
    id: qhash,
    kind: 'INCLUSION',
    span: question,
    question,
    plainQuestion: question,
    facts,
    qhash,
  });
  const program = (nctId: string, qs: SoftQuestion[]): CriteriaProgram =>
    ({ nctId, hard: [], soft: qs }) as unknown as CriteriaProgram;
  const ECOG = 'The patient has an ECOG performance status of 0 or 1.';

  it('fills questions with no verdict or a model’s Unknown, and never replaces a real answer', () => {
    const trials = [
      program('NCT1', [
        soft('q-ecog', ECOG, ['ecog']),
        soft('q-open', 'The patient has ILD.', ['conditions']),
      ]),
      program('NCT2', [soft('q-cached', ECOG, ['ecog']), soft('q-unknown', ECOG, ['ecog'])]),
    ];
    const cached = { 'q-cached': 'DOES_NOT_APPLY', 'q-unknown': 'UNKNOWN' } as const;
    const verdicts = settleVerdicts(trials, BASE, cached, NOW);
    expect(verdicts).toEqual({
      'q-ecog': 'APPLIES',
      'q-cached': 'DOES_NOT_APPLY',
      'q-unknown': 'APPLIES',
    });
    expect(settleQuestions(trials, BASE, cached, NOW)).toEqual({
      'q-ecog': 'APPLIES',
      'q-unknown': 'APPLIES',
    });
  });

  it('reads the union of the facts every trial lists for a shared question', () => {
    const trials = [
      program('NCT1', [soft('q', ECOG, [])]),
      program('NCT2', [soft('q', ECOG, ['ecog'])]),
    ];
    expect(settleQuestions(trials, BASE, {}, NOW)).toEqual({ q: 'APPLIES' });
    expect(settleQuestions([trials[0] as CriteriaProgram], BASE, {}, NOW)).toEqual({});
  });
});
