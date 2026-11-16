import { fakeProgram } from '../../test/fakePrograms';
import { cleanQuestion, qaPrompt, qaSources, validateQa } from './trialQa';

const program = fakeProgram('NCT90000001', {
  title: 'A pill for HER2-low breast cancer',
  plainSummary: 'This study tests a new pill. People take it every day.',
  burden: [{ item: 'NEW_BIOPSY', value: 'REQUIRED', span: 'A fresh tumor biopsy is required.' }],
});
const sources = qaSources(program);

describe('qaSources', () => {
  it('numbers the public sentences: title, summary, rules, burden and sites', () => {
    expect(sources.map((s) => [s.id, s.kind])).toEqual([
      ['S1', 'SUMMARY'],
      ['S2', 'SUMMARY'],
      ['S3', 'SUMMARY'],
      ['S4', 'INCLUSION'],
      ['S5', 'INCLUSION'],
      ['S6', 'BURDEN'],
      ['S7', 'SITES'],
    ]);
    expect(sources[6]?.text).toBe('Recruiting sites (1): Columbus, Ohio');
  });
});

describe('qaPrompt', () => {
  it('holds only the numbered public sentences and the question', () => {
    const p = qaPrompt(sources, 'Do I need a biopsy?');
    expect(p).toContain('S6 (what the study asks): A fresh tumor biopsy is required.');
    expect(p).toContain('QUESTION\nDo I need a biopsy?');
    expect(p).toMatch(/Never give medical advice/);
  });
});

describe('cleanQuestion', () => {
  it('trims, joins lines and rejects empty questions', () => {
    expect(cleanQuestion('  Do I need\n a biopsy?  ')).toBe('Do I need a biopsy?');
    expect(cleanQuestion('  ')).toBeNull();
    expect(cleanQuestion('x'.repeat(400))).toHaveLength(300);
  });
});

describe('validateQa', () => {
  const ok = (o: object) => validateQa(JSON.stringify(o), sources);

  it('accepts an answer whose citations all exist', () => {
    const r = ok({ found: true, answer: 'Yes, a new biopsy is required.', cites: ['S6'] });
    expect(r).toEqual({
      kind: 'ANSWER',
      answer: 'Yes, a new biopsy is required.',
      cites: [sources[5]],
    });
  });

  it('accepts a fenced JSON reply', () => {
    const r = validateQa(
      '```json\n{"found":true,"answer":"Every day.","cites":["S3"]}\n```',
      sources,
    );
    expect(r.kind).toBe('ANSWER');
  });

  it('fails closed on anything else', () => {
    expect(validateQa('not json', sources).kind).toBe('NOT_FOUND');
    expect(ok({ found: false, answer: '', cites: [] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'Yes.', cites: [] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'Yes.', cites: ['S99'] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'Yes.', cites: ['S6', 'S42'] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'x'.repeat(800), cites: ['S1'] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'You are eligible.', cites: ['S4'] }).kind).toBe('NOT_FOUND');
  });
});

describe('validateQa guards', () => {
  const ok = (o: object) => validateQa(JSON.stringify(o), sources);
  it('never lets the answer tell the reader whether they can join', () => {
    for (const answer of [
      'You can join this trial.',
      'You qualify for it.',
      'You may be eligible.',
      'You are a good fit.',
      'You should sign up.',
    ])
      expect(ok({ found: true, answer, cites: ['S1'] }).kind).toBe('NOT_FOUND');
  });

  it('rejects numbers that are not in the cited sentences, and non-string citations', () => {
    expect(ok({ found: true, answer: 'It pays $5000.', cites: ['S1'] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'Yes.', cites: ['S6', 7] }).kind).toBe('NOT_FOUND');
    expect(ok({ found: true, answer: 'It runs at 1 site.', cites: ['S7'] }).kind).toBe('ANSWER');
  });
});
