// Messages with a count read right for one and for many, in every language (AGENTS.md §5.4).
import { describe, expect, it } from 'vitest';
import {
  LANGUAGES,
  translatorFor,
  type Brief,
  type BriefQuestion,
  type Language,
  type MessageKey,
} from '../../application';
import { questionNote } from '../components/patient/BriefDocument';
import { briefPdfBlocks, criteriaLine } from './briefPdf';
import { burdenValue } from './burden';
import { pluralOf } from './format';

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
        encrypted: t('privacy.ledgerEncryptedOther', { count: 3 }),
        cloud: t('privacy.ledgerCloudOne', { count: 1 }),
        public: t('privacy.ledgerPublicOther', { count: 2 }),
      }),
    ).toBe(
      '1 check on this device · 3 encrypted uploads (only you hold the key) · 1 de-identified summary sent to the cloud AI · 2 public downloads',
    );
  });

  it('sums up a trial’s rules for one rule and for many', () => {
    const en = translatorFor('en');
    expect(criteriaLine(en, 'en', { met: 1, total: 1, open: 0 })).toBe(
      '1 of 1 rule met, 0 still open',
    );
    expect(criteriaLine(en, 'en', { met: 5, total: 6, open: 1 })).toBe(
      '5 of 6 rules met, 1 still open',
    );
    const it_ = translatorFor('it');
    expect(criteriaLine(it_, 'it', { met: 1, total: 2, open: 1 })).toBe(
      '1 su 2 regole soddisfatte, 1 ancora aperta',
    );
    expect(criteriaLine(it_, 'it', { met: 0, total: 2, open: 2 })).toBe(
      '0 su 2 regole soddisfatte, 2 ancora aperte',
    );
  });

  it('builds the screening summaries from one count at a time', () => {
    const t = translatorFor('en');
    const counted = (count: number, one: MessageKey, other: MessageKey) =>
      t(pluralOf('en', count) === 'one' ? one : other, { count });
    const rules = (trials: number, shortlisted: number) =>
      t('results.progressRules', {
        trials: counted(
          trials,
          'results.progressRulesTrialsOne',
          'results.progressRulesTrialsOther',
        ),
        shortlisted: counted(
          shortlisted,
          'results.progressRulesShortlistedOne',
          'results.progressRulesShortlistedOther',
        ),
      });
    expect(rules(1, 1)).toBe('Checked 1 trial with rules. 1 needs a closer look.');
    expect(rules(2, 2)).toBe('Checked 2 trials with rules. 2 need a closer look.');
    const done = (n: number) =>
      t('results.doneSummary', {
        trials: counted(n, 'results.checkedTrialsOne', 'results.checkedTrialsOther'),
        onDevice: counted(n, 'results.doneOnDeviceOne', 'results.doneOnDeviceOther'),
        inCloud: n,
        unknown: counted(n, 'results.doneUnknownOne', 'results.doneUnknownOther'),
      });
    expect(done(1)).toBe(
      'Checked 1 trial. 1 question answered on this device, 1 in the private cloud backup. 1 stayed unknown.',
    );
    expect(done(2)).toBe(
      'Checked 2 trials. 2 questions answered on this device, 2 in the private cloud backup. 2 stayed unknown.',
    );
    const demo = (n: number) =>
      t('results.demoSummary', {
        trials: counted(n, 'results.checkedTrialsOne', 'results.checkedTrialsOther'),
        prepared: counted(n, 'results.demoPreparedOne', 'results.demoPreparedOther'),
        onDevice: n,
      });
    expect(demo(1)).toContain('1 question was answered in advance');
    expect(demo(2)).toContain('2 questions were answered in advance');
    const fr = translatorFor('fr');
    expect(fr('results.doneUnknownOne', { count: 1 })).toBe('1 est restée sans réponse.');
    expect(fr('results.doneUnknownOther', { count: 2 })).toBe('2 sont restées sans réponse.');
  });

  it('agrees “confirmed” with the count in French, Spanish and Italian', () => {
    const confirmed = (language: Language, count: number) =>
      translatorFor(language)(
        pluralOf(language, count) === 'one' ? 'home.factsConfirmedOne' : 'home.factsConfirmedOther',
        { count },
      );
    expect(confirmed('fr', 1)).toBe('1 confirmée');
    expect(confirmed('fr', 2)).toBe('2 confirmées');
    expect(confirmed('es', 1)).toBe('1 confirmado');
    expect(confirmed('it', 2)).toBe('2 confermati');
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
