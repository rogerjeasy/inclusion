import type { CriteriaProgram, ScreeningResults, TrialResult } from '../../domain';
import {
  compareCandidates,
  compareColumns,
  MAX_COMPARE,
  pickCompare,
  toggleCompare,
} from './compare';

const program = (nctId: string, extra: Partial<CriteriaProgram> = {}): CriteriaProgram => ({
  nctId,
  schemaVersion: 'facts-onc-1',
  programVersion: 'criteria-program-1',
  compilerVersion: 't',
  sourceHash: 'h',
  scope: ['BREAST'],
  phase: ['PHASE2'],
  title: `Trial ${nctId}`,
  plainSummary: 's',
  sites: [
    { facility: 'A', city: 'Boston', country: 'US', lat: 42.34, lon: -71.1, status: 'RECRUITING' },
    { facility: 'B', city: 'Columbus', country: 'US', lat: 40, lon: -83, status: 'RECRUITING' },
    { facility: 'C', city: 'SF', country: 'US', lat: 37.76, lon: -122.46, status: 'COMPLETED' },
  ],
  hard: [],
  soft: [],
  burden: [{ item: 'PLACEBO', value: 'NO', span: 'No placebo.' }],
  review: { status: 'AUTO' },
  ...extra,
});

const result = (nctId: string, extra: Partial<TrialResult> = {}): TrialResult => ({
  nctId,
  group: 'NEEDS_CONVERSATION',
  criteria: [
    crit('a', 'PASS', []),
    crit('b', 'OPEN', ['ecog', 'brain_mets_status']),
    crit('c', 'OPEN', ['ecog']),
    crit('d', 'FAIL', []),
  ],
  reasons: [],
  openKey: [],
  openOther: [],
  distanceKm: null,
  sitesInRadius: 0,
  nearestSite: null,
  notYetChecked: false,
  ...extra,
});

function crit(id: string, outcome: 'PASS' | 'FAIL' | 'OPEN', unknownFacts: string[]) {
  return {
    id,
    source: 'HARD' as const,
    kind: 'INCLUSION' as const,
    key: true,
    rescreened: false,
    truth: outcome === 'PASS' ? ('TRUE' as const) : ('UNKNOWN' as const),
    outcome,
    facts: [],
    unknownFacts,
    unknownReasons: [],
    span: id,
  };
}

const programs = new Map(
  ['NCT1', 'NCT2', 'NCT3', 'NCT4'].map((id) => [id, program(id)] as const),
);
const results: ScreeningResults = {
  trials: [result('NCT1'), result('NCT2', { group: 'POSSIBLE_MATCH' })],
  ranking: ['NCT2', 'NCT1'],
  excluded: [],
  shortlist: [],
};

describe('pickCompare and toggleCompare', () => {
  it('keeps known, distinct IDs up to the limit, in order', () => {
    expect(pickCompare(['NCT2', 'NCTX', 'NCT2', 'NCT1', 'NCT3', 'NCT4'], programs)).toEqual([
      'NCT2',
      'NCT1',
      'NCT3',
    ]);
  });

  it('adds and removes, and never goes above the limit', () => {
    expect(toggleCompare(['NCT1'], 'NCT2')).toEqual(['NCT1', 'NCT2']);
    expect(toggleCompare(['NCT1', 'NCT2'], 'NCT1')).toEqual(['NCT2']);
    const full = ['NCT1', 'NCT2', 'NCT3'];
    expect(full).toHaveLength(MAX_COMPARE);
    expect(toggleCompare(full, 'NCT4')).toEqual(full);
  });
});

describe('compareColumns', () => {
  it('lines up group, criteria counts and the open facts, most-cited first', () => {
    const [c] = compareColumns(['NCT1'], programs, results, null, '2026-11-15');
    expect(c).toMatchObject({
      nctId: 'NCT1',
      group: 'NEEDS_CONVERSATION',
      pass: 1,
      fail: 1,
      open: 2,
      openFacts: ['ecog', 'brain_mets_status'],
      recruitingSites: 2,
      nearestKm: null,
    });
    expect(c?.burden.PLACEBO?.value).toBe('NO');
    expect(c?.burden.NEW_BIOPSY).toBeUndefined();
  });

  it('measures the distance to the nearest recruiting site only', () => {
    const [c] = compareColumns(['NCT1'], programs, results, { lat: 37.76, lon: -122.46 }, 'x');
    // The completed San Francisco site is ignored; Columbus is the nearest recruiting one.
    expect(c?.nearestKm).toBeGreaterThan(3000);
    expect(c?.nearestKm).toBeLessThan(3700);
  });

  it('works before screening, with no group', () => {
    const [c] = compareColumns(['NCT3'], programs, null, null, '2026-11-15');
    expect(c).toMatchObject({ group: null, pass: 0, fail: 0, open: 0, openFacts: [] });
  });

  it('flags listings not updated for over a year', () => {
    const old = new Map([
      ['OLD', program('OLD', { lastUpdated: '2025-06-01' })],
      ['NEW', program('NEW', { lastUpdated: '2026-10-01' })],
    ]);
    const cols = compareColumns(['OLD', 'NEW'], old, null, null, '2026-11-15');
    expect(cols.map((c) => c.stale)).toEqual([true, false]);
  });
});

describe('compareCandidates', () => {
  it('offers saved trials first, then the ranked results, without duplicates', () => {
    expect(compareCandidates(['NCT4', 'NCT1', 'GONE'], results, programs)).toEqual([
      'NCT4',
      'NCT1',
      'NCT2',
    ]);
  });
});
