import { fakeProgram } from '../../test/fakePrograms';
import { browseParams, browseTrials, DEFAULT_BROWSE, parseBrowse } from './browse';

const site = (lat: number, lon: number, status: 'RECRUITING' | 'COMPLETED' = 'RECRUITING') => ({
  facility: 'F',
  city: 'Columbus',
  country: 'United States',
  lat,
  lon,
  status,
});

const programs = [
  fakeProgram('NCT00000001', {
    title: 'Pill for HER2-low breast cancer',
    phase: ['PHASE1', 'PHASE2'],
    lastUpdated: '2026-09-01',
    burden: [
      { item: 'PLACEBO', value: 'NO', span: 'x' },
      { item: 'NEW_BIOPSY', value: 'REQUIRED', span: 'x' },
    ],
    sites: [site(40, -83)],
  }),
  fakeProgram('NCT00000002', {
    title: 'Lung cancer vaccine',
    scope: ['NSCLC'],
    phase: ['PHASE3'],
    lastUpdated: '2026-11-01',
    burden: [{ item: 'NEW_BIOPSY', value: 'NOT_REQUIRED', span: 'x' }],
    sites: [site(42.34, -71.1), site(40, -83, 'COMPLETED')],
  }),
  fakeProgram('NCT00000003', {
    title: 'Early study',
    phase: ['EARLY_PHASE1'],
    lastUpdated: '2026-10-01',
    burden: [],
    sites: [site(37.76, -122.46)],
  }),
];
const ids = (xs: { program: { nctId: string } }[]) => xs.map((x) => x.program.nctId);
const columbus = { lat: 40, lon: -83 };

describe('browseTrials', () => {
  it('lists everything, most recently updated first, by default', () => {
    expect(ids(browseTrials(programs, DEFAULT_BROWSE, null))).toEqual([
      'NCT00000002',
      'NCT00000003',
      'NCT00000001',
    ]);
  });

  it('filters by cancer type and phase (a phase 1/2 study counts as both)', () => {
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, cancer: 'NSCLC' }, null))).toEqual([
      'NCT00000002',
    ]);
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, phase: 'PHASE1' }, null))).toEqual([
      'NCT00000003',
      'NCT00000001',
    ]);
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, phase: 'PHASE2' }, null))).toEqual([
      'NCT00000001',
    ]);
  });

  it('searches every word, ignoring case and accents', () => {
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, query: 'HÉR2 pill' }, null))).toEqual([
      'NCT00000001',
    ]);
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, query: 'nct00000002' }, null))).toEqual([
      'NCT00000002',
    ]);
  });

  it('keeps only what the registry states for burden filters', () => {
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, noPlacebo: true }, null))).toEqual([
      'NCT00000001',
    ]);
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, noNewBiopsy: true }, null))).toEqual([
      'NCT00000002',
    ]);
  });

  it('measures and filters by the nearest recruiting site', () => {
    const r = browseTrials(programs, { ...DEFAULT_BROWSE, sort: 'DISTANCE' }, columbus);
    expect(ids(r)).toEqual(['NCT00000001', 'NCT00000002', 'NCT00000003']);
    expect(r[0]?.nearestKm).toBe(0);
    expect(r[1]?.recruitingSites).toBe(1);
    expect(
      ids(browseTrials(programs, { ...DEFAULT_BROWSE, withinKm: 1500 }, columbus)).sort(),
    ).toEqual(['NCT00000001', 'NCT00000002']);
  });

  it('can sort by the latest phase', () => {
    expect(ids(browseTrials(programs, { ...DEFAULT_BROWSE, sort: 'PHASE' }, null))[0]).toBe(
      'NCT00000002',
    );
  });
});

describe('parseBrowse and browseParams', () => {
  it('round-trips filters and ignores junk', () => {
    const f = {
      ...DEFAULT_BROWSE,
      query: 'her2',
      cancer: 'BREAST' as const,
      phase: 'PHASE2' as const,
      withinKm: 300,
      noPlacebo: true,
      sort: 'DISTANCE' as const,
    };
    expect(parseBrowse(new URLSearchParams(browseParams(f)))).toEqual(f);
    expect(parseBrowse(new URLSearchParams('cancer=LIVER&phase=9&within=-4&sort=evil'))).toEqual(
      DEFAULT_BROWSE,
    );
    expect(browseParams(DEFAULT_BROWSE)).toEqual({});
  });
});
