// After-Visit Summary reader (Visit Loop): rules first, the device model only adds, every quote is
// verbatim, medicines map to classes through the RxNorm table.
import { describe, expect, it } from 'vitest';
import {
  avsPrompt,
  avsSchema,
  answerableFacts,
  medStatus,
  mergeReadings,
  parseLooseDate,
  readAvsRules,
  validateAvs,
  type AvsDoc,
} from './afterVisit';
import { SAMPLE_AFTER_VISITS } from './afterVisitSamples';

const ROSA = SAMPLE_AFTER_VISITS.rosa.text;
const doc = (text: string | null, document: AvsDoc['document'] = 'CLINICAL_NOTE'): AvsDoc => ({
  text,
  document,
  title: 'After-Visit Summary',
  date: '2026-11-15',
});

describe('readAvsRules', () => {
  const r = readAvsRules({ ...doc(ROSA), text: ROSA }, ['lvef_percent']);

  it('answers the open LVEF question, dated by the echo on its line, with the exact words', () => {
    expect(r.answers).toHaveLength(1);
    const a = r.answers[0];
    expect(a?.open).toBe(true);
    expect(a?.checked).toBe(true);
    expect(a?.candidate).toMatchObject({
      id: 'lvef_percent',
      value: 58,
      method: 'DETERMINISTIC',
      observedAt: '2026-10-01',
      source: { document: 'CLINICAL_NOTE', quote: 'LVEF 58%' },
    });
    expect(ROSA).toContain(a?.candidate.source.quote);
  });

  it('finds the planned capecitabine and maps it to its class', () => {
    expect(r.medications).toEqual([
      expect.objectContaining({
        drug: 'capecitabine',
        therapyClass: 'ANTIMETABOLITE',
        status: 'PLANNED',
        fromModel: false,
        checked: true,
      }),
    ]);
    expect(ROSA).toContain(r.medications[0]?.quote);
  });

  it('finds the planned CT and the next visit date', () => {
    expect(r.procedures.map((p) => p.kind)).toEqual(['CT']);
    expect(r.nextVisit).toMatchObject({ date: '2026-12-15', fromModel: false });
  });

  it('tells planned, started, continuing and stopped medicines apart', () => {
    expect(medStatus('Plan: start capecitabine')).toBe('PLANNED');
    expect(medStatus('Started letrozole today')).toBe('NEW');
    expect(medStatus('Continue osimertinib 80 mg daily')).toBe('CURRENT');
    expect(medStatus('Stop eribulin')).toBe('STOPPED');
  });

  it('reads several medicines in one sentence', () => {
    const m = readAvsRules(
      {
        ...doc('Plan: start carboplatin and pemetrexed.'),
        text: 'Plan: start carboplatin and pemetrexed.',
      },
      [],
    );
    expect(m.medications.map((x) => x.drug).sort()).toEqual(['carboplatin', 'pemetrexed']);
  });

  it('ignores a next-visit date in the past', () => {
    const t = 'Next visit: 2026-01-02.';
    expect(readAvsRules({ ...doc(t), text: t }, []).nextVisit).toBeNull();
  });
});

describe('parseLooseDate', () => {
  it('reads ISO, month-only and US dates, and refuses impossible ones', () => {
    expect(parseLooseDate('on 2026-12-15')).toBe('2026-12-15');
    expect(parseLooseDate('Echo 2026-10:')).toBe('2026-10-01');
    expect(parseLooseDate('12/3/2026')).toBe('2026-12-03');
    expect(parseLooseDate('2026-02-30')).toBeNull();
    expect(parseLooseDate('no date')).toBeNull();
  });
});

describe('validateAvs (the device model)', () => {
  const reply = JSON.stringify({
    answers: [
      { id: 'lvef_percent', value: 58, quote: 'LVEF 58%' },
      { id: 'lvef_percent', value: 60, quote: 'LVEF 60%' }, // not in the text
      { id: 'anc', value: 'x', quote: 'blood counts' }, // not a number
      { id: 'not_a_fact', value: 1, quote: 'Plan' },
    ],
    medications: [
      { name: 'Xeloda', status: 'PLANNED', quote: 'start capecitabine 1000 mg/m2' },
      { name: 'aspirin', status: 'NEW', quote: 'Plan' }, // not in the RxNorm table
      { name: 'eribulin', status: 'STOPPED', quote: 'start capecitabine' }, // quote names another drug
    ],
    procedures: [
      { kind: 'CT', quote: 'repeat CT chest' },
      { kind: 'SPACESHIP', quote: 'Plan' },
    ],
    nextVisit: { date: '2026-12-15', quote: 'Next visit: 2026-12-15' },
  });

  it('keeps only quoted values in their domain, and medicines the quote itself names', () => {
    const r = validateAvs(reply, doc(ROSA), ['lvef_percent', 'anc']);
    expect(r.answers.map((a) => [a.candidate.id, a.candidate.value, a.candidate.method])).toEqual([
      ['lvef_percent', 58, 'DEVICE_MODEL'],
    ]);
    expect(r.medications.map((m) => [m.drug, m.therapyClass, m.status])).toEqual([
      ['capecitabine', 'ANTIMETABOLITE', 'PLANNED'],
    ]);
    expect(r.procedures.map((p) => p.kind)).toEqual(['CT']);
    expect(r.nextVisit?.date).toBe('2026-12-15');
  });

  it('marks photo quotes unchecked when the device found no text to check them against', () => {
    const r = validateAvs(reply, doc(null, 'REPORT_PHOTO'), ['lvef_percent']);
    expect(r.answers.every((a) => !a.checked)).toBe(true);
    expect(r.medications.every((m) => !m.checked)).toBe(true);
  });

  it('fails closed on anything that is not JSON', () => {
    expect(validateAvs('LVEF is 58', doc(ROSA), []).answers).toEqual([]);
    expect(validateAvs('null', doc(ROSA), []).medications).toEqual([]);
  });

  it('merges: the rules win, the model only adds what they missed', () => {
    const rules = readAvsRules({ ...doc(ROSA), text: ROSA }, ['lvef_percent']);
    const model = validateAvs(reply, doc(ROSA), ['lvef_percent']);
    const m = mergeReadings(rules, model);
    expect(m.answers).toHaveLength(1);
    expect(m.answers[0]?.candidate.method).toBe('DETERMINISTIC');
    expect(m.medications).toHaveLength(1);
  });

  it('asks only about the open facts it can state as values, plus the report facts', () => {
    const facts = answerableFacts(['anc', 'prior_therapy_classes']);
    expect(facts).toContain('anc');
    expect(facts).not.toContain('prior_therapy_classes');
    expect(facts).toContain('lvef_percent');
    expect(avsPrompt(['anc'], 'text')).toContain('anc: a number');
    expect(JSON.stringify(avsSchema(facts))).toContain('"medications"');
  });
});
