import { forge, setFact, type FactStore } from './facts';
import { acceptsFreeText, interviewPlan, interviewPrompt, validateInterview } from './interview';

const at = '2026-11-15T10:00:00Z';
const confirmed = (facts: Record<string, string | number>): FactStore =>
  Object.entries(facts).reduce<FactStore>(
    (s, [id, value]) => setFact(s, id, { value }, 'PATIENT', at),
    {},
  );

describe('interviewPlan', () => {
  it('asks the cancer type first, and cancer-specific markers only once it is known', () => {
    const ids = interviewPlan({}).map((s) => s.id);
    expect(ids[0]).toBe('primary_cancer');
    expect(ids).not.toContain('er_status');
    expect(ids).not.toContain('egfr_status');
    expect(interviewPlan(confirmed({ primary_cancer: 'NSCLC' })).map((s) => s.id)).toContain(
      'egfr_status',
    );
  });

  it('follows the answers: breast markers for breast cancer only', () => {
    const ids = interviewPlan(confirmed({ primary_cancer: 'BREAST', sex_at_birth: 'MALE' })).map(
      (s) => s.id,
    );
    expect(ids).toContain('her2_status');
    expect(ids).not.toContain('egfr_status');
    expect(ids).not.toContain('pregnancy_status');
  });

  it('marks confirmed facts as known, but not facts still waiting for review', () => {
    let store = confirmed({ primary_cancer: 'NSCLC' });
    store = forge(
      store,
      [{ id: 'ecog', value: 1, method: 'DETERMINISTIC', source: { document: 'CLINICAL_NOTE' } }],
      at,
    );
    const plan = interviewPlan(store);
    expect(plan.find((s) => s.id === 'primary_cancer')?.known).toBe(true);
    expect(plan.find((s) => s.id === 'ecog')?.known).toBe(false);
  });
});

describe('free text', () => {
  it('is offered only where a value can be read from words', () => {
    expect(acceptsFreeText('her2_status')).toBe(true);
    expect(acceptsFreeText('measurable_disease')).toBe(true);
    expect(acceptsFreeText('ecog')).toBe(true);
    expect(acceptsFreeText('last_systemic_therapy_date')).toBe(false);
    expect(acceptsFreeText('prior_therapy_classes')).toBe(false);
  });

  it('builds a prompt with the closed list and the answer only', () => {
    const p = interviewPrompt('her2_status', 'My report said HER2 1+.');
    expect(p).toContain('one of NEGATIVE, LOW, POSITIVE');
    expect(p).toContain('IHC 1+ is LOW');
    expect(p).toContain('ANSWER\nMy report said HER2 1+.');
  });
});

describe('validateInterview', () => {
  const answer = 'The doctor said it was HER2 low, IHC 1+.';
  const read = (o: object, id = 'her2_status', a = answer) =>
    validateInterview(id, JSON.stringify(o), a);

  it('accepts a value in the domain, quoted from the answer', () => {
    expect(read({ value: 'low', quote: 'HER2 low, IHC 1+' })).toEqual({
      value: 'LOW',
      quote: 'HER2 low, IHC 1+',
    });
    expect(
      read({ value: 2, quote: 'two treatments' }, 'prior_lines_metastatic', 'I had two treatments'),
    ).toEqual({ value: 2, quote: 'two treatments' });
    expect(
      read({ value: true, quote: 'can be measured' }, 'measurable_disease', 'It can be measured.'),
    ).toEqual({ value: true, quote: 'can be measured' });
  });

  it('fails closed on a value outside the list, an invented quote or a missing value', () => {
    expect(read({ value: 'MAYBE', quote: 'HER2 low' })).toBeNull();
    expect(read({ value: 'LOW', quote: 'HER2 is 3+' })).toBeNull();
    expect(read({ value: null, quote: '' })).toBeNull();
    expect(read({ value: 9, quote: 'nine' }, 'ecog', 'nine')).toBeNull();
    expect(validateInterview('her2_status', 'nonsense', answer)).toBeNull();
    expect(
      read({ value: '2026-01-01', quote: 'January' }, 'last_systemic_therapy_date', 'January'),
    ).toBeNull();
  });
});

describe('validateInterview numbers', () => {
  const read = (id: string, value: unknown, quote: string, answer: string) =>
    validateInterview(id, JSON.stringify({ value, quote }), answer);

  it('accepts a number the person wrote, in digits or words', () => {
    expect(read('prior_lines_metastatic', 2, 'two treatments', 'I had two treatments')).toEqual({
      value: 2,
      quote: 'two treatments',
    });
    expect(read('age_years', '62', 'I am 62', 'I am 62, diagnosed at 45')?.value).toBe(62);
  });

  it('rejects numbers the person never wrote, and words turned into digits', () => {
    expect(read('prior_lines_metastatic', 'unknown', "I don't know", "I don't know")).toBeNull();
    expect(read('prior_lines_metastatic', '1-2', 'one or two', 'maybe one or two')).toBeNull();
    expect(read('age_years', 45, 'I am 62', 'I am 62, diagnosed at 45')).toBeNull();
    expect(read('pdl1_tps_percent', 50, 'I', 'I think it was high')).toBeNull();
  });

  it('needs more than a letter as the quote for a listed value', () => {
    expect(read('her2_status', 'LOW', 'I', 'I think HER2 was low')).toBeNull();
  });
});
