import { describe, expect, it } from 'vitest';
import { LANGUAGES, translatorFor, type Brief } from '../../application';
import { briefPdfBlocks, pdfText, renderBriefPdf } from './briefPdf';

const BRIEF: Brief = {
  v: 1,
  createdAt: '2026-11-15T10:00:00.000Z',
  facts: [
    { id: 'primary_cancer', value: 'BREAST', source: 'DIAGNOSIS', method: 'DETERMINISTIC' },
    { id: 'ecog', value: 1, source: 'MANUAL', method: 'PATIENT' },
  ],
  trials: [
    {
      nctId: 'NCT90000001',
      title: 'Study of a new pill',
      group: 'POSSIBLE_MATCH',
      phase: ['PHASE2'],
      distanceKm: 12,
      open: ['No prior ADC'],
      criteria: { met: 5, open: 1, total: 6 },
      nearby: [{ facility: 'Synthetic Cancer Center', city: 'Columbus', state: 'Ohio', km: 12 }],
    },
  ],
  questions: [
    { fact: 'brain_mets_status', settles: 3 },
    { fact: 'her2_status', settles: 0, disputed: true },
  ],
  calendar: [{ nctId: 'NCT90000002', date: '2026-12-03' }],
  doorChecks: [{ therapyClass: 'ADC', label: 'ADC', closes: ['NCT1'], opens: [] }] as never,
  bundleVersion: 3,
  disputes: [
    {
      fact: 'her2_status',
      current: 'LOW',
      values: [
        { value: 'LOW', source: 'PATHOLOGY_REPORT', date: '2026-03-14' },
        { value: 'NEGATIVE', source: 'PATHOLOGY_REPORT', date: '2024-05-01' },
      ],
    },
  ],
};

describe('Oncologist Brief PDF (CARE-01)', () => {
  const t = translatorFor('en');
  const blocks = briefPdfBlocks(BRIEF, t, 'en', { synthetic: true });
  const text = blocks.map((b) => ('text' in b ? b.text : '')).join('\n');

  it('holds everything the brief lists: facts, matches with NCT IDs, status, sites, dates, questions', () => {
    for (const s of [
      'Cancer type',
      'NCT90000001',
      'Possible match',
      '5 of 6 rules met, 1 still open',
      'Synthetic Cancer Center, Columbus, Ohio',
      'NCT90000002',
      'Records that disagree',
      'your records disagree',
      'Synthetic patient',
    ])
      expect(text).toContain(s);
    expect(blocks.filter((b) => b.kind === 'heading').length).toBeGreaterThanOrEqual(6);
    expect(text.indexOf('brain')).toBeLessThan(text.indexOf('Records that disagree'));
  });

  it('keeps the calm wording: never "eligible"', () => {
    expect(text).not.toMatch(/eligib/i);
  });

  it('prints every character of the five languages, and replaces the rest', () => {
    expect(pdfText('Créé · größer → ≥ 50 € “ok”')).toBe('Créé · größer -> >= 50 € “ok”');
    expect(pdfText('漢字')).toBe('??');
    for (const lang of LANGUAGES) {
      const b = briefPdfBlocks(BRIEF, translatorFor(lang), lang);
      for (const x of b)
        if ('text' in x) expect(pdfText(x.text).includes('?')).toBe(x.text.includes('?'));
    }
  });

  it('renders a PDF file on the device', async () => {
    const blob = await renderBriefPdf(blocks, 'Inclusion');
    expect(blob.type).toBe('application/pdf');
    const head = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()).slice(0, 5));
    expect(head).toBe('%PDF-');
  });
});
