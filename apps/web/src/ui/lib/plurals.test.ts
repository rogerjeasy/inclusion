// Messages with a count read right for one and for many, in every language (AGENTS.md §5.4).
import { describe, expect, it } from 'vitest';
import { LANGUAGES, translatorFor, type Brief, type BriefQuestion } from '../../application';
import { questionNote } from '../components/patient/BriefDocument';
import { briefPdfBlocks } from './briefPdf';
import { burdenValue } from './burden';

const question = (q: Partial<BriefQuestion>): BriefQuestion => ({
  fact: 'brain_mets_status',
  settles: 0,
  ...q,
});

describe('singular and plural copy', () => {
  it('says how many trials a question settles or leaves open', () => {
    const t = translatorFor('en');
    expect(questionNote(t, 'en', question({ settles: 1 }))).toBe('This would settle 1 trial.');
    expect(questionNote(t, 'en', question({ settles: 2 }))).toBe('This would settle 2 trials.');
    expect(questionNote(t, 'en', question({ openIn: 1 }))).toBe('This is still open in 1 trial.');
    expect(questionNote(t, 'en', question({ openIn: 2 }))).toBe('This is still open in 2 trials.');
    const fr = translatorFor('fr');
    expect(questionNote(fr, 'fr', question({ settles: 1 }))).toBe('Cela trancherait 1 essai.');
    expect(questionNote(fr, 'fr', question({ settles: 2 }))).toBe('Cela trancherait 2 essais.');
  });

  it('uses the same wording in the PDF brief', () => {
    const t = translatorFor('en');
    const text = (settles: number) =>
      briefPdfBlocks({ ...BRIEF, questions: [question({ settles })] }, t, 'en')
        .map((b) => ('text' in b ? b.text : ''))
        .join('\n');
    expect(text(1)).toContain('This would settle 1 trial.');
    expect(text(2)).toContain('This would settle 2 trials.');
  });

  it('describes a visit every week or every few weeks', () => {
    const en = translatorFor('en');
    expect(burdenValue(en, 'en', 'EVERY_1_WEEKS')).toBe('About every 1 week');
    expect(burdenValue(en, 'en', 'EVERY_2_WEEKS')).toBe('About every 2 weeks');
    expect(burdenValue(en, 'en', '1_MONTHS')).toBe('About 1 month');
    expect(burdenValue(en, 'en', '12_MONTHS')).toBe('About 12 months');
    const de = translatorFor('de');
    expect(burdenValue(de, 'de', '1_MONTHS')).toBe('Etwa 1 Monat');
    expect(burdenValue(de, 'de', '6_MONTHS')).toBe('Etwa 6 Monate');
  });

  it('fills the open-question and privacy-ledger counts', () => {
    const t = translatorFor('en');
    expect(t('results.openOne', { count: 1 })).toBe('1 open question');
    expect(t('results.openOther', { count: 2 })).toBe('2 open questions');
    expect(
      t('privacy.ledgerSummary', {
        onDevice: t('privacy.ledgerOnDeviceOne', { count: 1 }),
        patient: t('privacy.ledgerPatientOther', { count: 0 }),
        public: t('privacy.ledgerPublicOther', { count: 2 }),
      }),
    ).toBe('1 check on this device · 0 requests carrying your data · 2 public downloads');
  });

  it('has a singular and a plural in every language', () => {
    for (const language of LANGUAGES) {
      const t = translatorFor(language);
      expect(t('results.excludedOne', { count: 1 })).not.toBe(
        t('results.excludedOther', { count: 1 }),
      );
      expect(t('door.opensOne', { count: 1 })).not.toBe(t('door.opensOther', { count: 1 }));
    }
  });
});

const BRIEF: Brief = {
  v: 1,
  createdAt: '2026-11-15T10:00:00.000Z',
  facts: [],
  trials: [],
  questions: [],
  calendar: [],
  doorChecks: [],
  bundleVersion: 3,
};
