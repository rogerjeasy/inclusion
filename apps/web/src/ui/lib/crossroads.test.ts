import { translatorFor, type KeepDoorsOpenBrief } from '../../application';
import { briefPdfBlocks } from './briefPdf';
import { crossroadsPdfBlocks, durationText, monthsText, pathName } from './crossroads';

const t = translatorFor('en');
const section: KeepDoorsOpenBrief = {
  createdAt: '2026-11-20T10:00:00Z',
  stopAfterMonths: 6,
  openNow: 3,
  paths: [
    {
      letter: 'A',
      kind: 'THERAPY',
      label: 'Sacituzumab govitecan',
      therapyClass: 'ADC_TOPO1',
      nctId: null,
      startDate: '2026-11-20',
      stopDate: '2027-05-20',
      openNow: 3,
      closed: [{ nctId: 'NCT99000401', spans: ['Prior topoisomerase-I ADC'] }],
      stillOpen: [],
      opened: ['NCT99000404'],
      opensOn: [],
      km: null,
      monthlyMinutes: null,
    },
    {
      letter: 'B',
      kind: 'TRIAL',
      label: 'NCT99000401',
      therapyClass: 'INVESTIGATIONAL',
      nctId: 'NCT99000401',
      startDate: '2026-11-20',
      stopDate: '2027-05-20',
      openNow: 2,
      closed: [],
      stillOpen: ['NCT99000402'],
      opened: [],
      opensOn: [{ nctId: 'NCT99000402', date: '2027-06-10' }],
      km: 104,
      monthlyMinutes: 297,
    },
  ],
};

describe('Crossroads words', () => {
  it('names paths and horizons', () => {
    expect(monthsText(t, 'en', 1)).toBe('1 month');
    expect(monthsText(t, 'en', 6)).toBe('6 months');
    expect(pathName(t, { kind: 'WATCH', label: null, therapyClass: null, nctId: null })).toBe(
      'Wait and watch',
    );
    expect(pathName(t, section.paths[1] as KeepDoorsOpenBrief['paths'][number])).toBe(
      'Join a trial now: NCT99000401',
    );
  });

  it('says travel time in hours and minutes, in the active language', () => {
    expect(durationText('en', 45)).toBe('45 min');
    expect(durationText('en', 120)).toBe('2 hr');
    expect(durationText('en', 297)).toBe('4 hr 57 min');
    expect(durationText('fr', 297)).toMatch(/^4\sh 57\smin$/);
    expect(durationText('de', 297)).toBe('4 Std. 57 Min.');
    expect(durationText('en', -5)).toBe('0 min');
    expect(durationText('en', Number.NaN)).toBe('0 min');
  });

  it('lays out the Keep-doors-open section for the PDF', () => {
    const text = crossroadsPdfBlocks(section, t, 'en')
      .map((b) => ('text' in b ? b.text : ''))
      .join('\n');
    expect(text).toContain('Keep-doors-open brief');
    expect(text).toContain('Closes 1 of 3 open trials');
    expect(text).toContain('NCT99000401: Prior topoisomerase-I ADC');
    expect(text).toContain('104 km to the nearest site · about 4 hr 57 min of travel a month');
    expect(text).not.toMatch(/recommend(ed|s)? path|eligible/i);
  });

  it('is part of the brief PDF only when the patient added it', () => {
    const base = {
      v: 1 as const,
      createdAt: '2026-11-20T10:00:00Z',
      facts: [],
      trials: [],
      questions: [],
      calendar: [],
      doorChecks: [],
      bundleVersion: 1,
    };
    const has = (b: Parameters<typeof briefPdfBlocks>[0]) =>
      briefPdfBlocks(b, t, 'en').some((x) => 'text' in x && x.text === 'Keep-doors-open brief');
    expect(has(base)).toBe(false);
    expect(has({ ...base, crossroads: section })).toBe(true);
  });
});
