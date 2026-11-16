// Compiled trials for UI tests. Synthetic: invented NCT IDs, sites and wording.
import type { CriteriaProgram } from '../application';

export function fakeProgram(nctId: string, extra: Partial<CriteriaProgram> = {}): CriteriaProgram {
  return {
    nctId,
    schemaVersion: 'facts-onc-1',
    programVersion: 'criteria-program-1',
    compilerVersion: 'test',
    sourceHash: 'h',
    scope: ['BREAST'],
    phase: ['PHASE2'],
    lastUpdated: '2026-10-01',
    title: `Study ${nctId}`,
    plainSummary: `A synthetic study called ${nctId}.`,
    sites: [
      {
        facility: 'Synthetic Cancer Center',
        city: 'Columbus',
        state: 'Ohio',
        country: 'United States',
        lat: 40,
        lon: -83.02,
        status: 'RECRUITING',
      },
    ],
    hard: [
      {
        id: 'h1',
        kind: 'INCLUSION',
        span: 'Histologically confirmed breast cancer',
        op: 'eq',
        fact: 'primary_cancer',
        value: 'BREAST',
      },
      {
        id: 'h2',
        kind: 'INCLUSION',
        span: 'ECOG performance status 0-1',
        op: 'lte',
        fact: 'ecog',
        value: 1,
      },
    ],
    soft: [],
    burden: [{ item: 'PLACEBO', value: 'NO', span: 'There is no placebo.' }],
    review: { status: 'AUTO' },
    ...extra,
  };
}

export const FAKE_PROGRAMS: readonly CriteriaProgram[] = [
  fakeProgram('NCT90000001', { title: 'Study of a new pill for HER2-low breast cancer' }),
  fakeProgram('NCT90000002', {
    title: 'Study of an infusion after two prior treatments',
    phase: ['PHASE3'],
    burden: [{ item: 'PLACEBO', value: 'YES', span: 'Placebo arm.' }],
  }),
  fakeProgram('NCT90000003', { title: 'Study of a vaccine', scope: ['NSCLC'] }),
];
