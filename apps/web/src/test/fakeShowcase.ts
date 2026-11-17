// A ShowcasePort for UI tests. The fixture has the shape of the hosted showcase; its trials and
// patient are test data only (the real file is built by eval/scripts/build-showcase.ts).
import { vi } from 'vitest';
import type { Showcase, ShowcasePort } from '../application';

export const SHOWCASE_FIXTURE: Showcase = {
  v: 1,
  builtAt: '2026-11-16T09:00:00.000Z',
  bundle: { version: 5, trials: 485, builtAt: '2026-11-16T08:00:00.000Z' },
  patient: {
    id: 'rosa',
    name: 'Rosa',
    facts: 27,
    groups: { POSSIBLE_MATCH: 2, NEEDS_CONVERSATION: 90, NOT_A_MATCH: 22 },
  },
  stats: [
    { id: 'healthData', value: 0 },
    { id: 'trials', value: 485 },
    { id: 'languages', value: 5 },
    { id: 'platforms', value: 3 },
  ],
  trials: [
    {
      id: 'NCT00000001',
      title: 'Test trial for triple-negative breast cancer',
      condition: 'breast',
      phase: ['PHASE2'],
      city: 'Boston, MA',
      distanceKm: 6,
      status: 'possible',
    },
    {
      id: 'NCT00000002',
      title: 'Test trial that opens later',
      condition: 'breast',
      phase: ['PHASE3'],
      city: 'Cambridge, MA',
      distanceKm: 9,
      status: 'later',
      opensOn: '2026-12-03',
    },
    {
      id: 'NCT00000003',
      title: 'Test trial for non-small cell lung cancer',
      condition: 'lung',
      phase: ['PHASE1', 'PHASE2'],
      city: null,
      distanceKm: null,
      status: 'unknown',
      openQuestions: 2,
    },
  ],
  screening: {
    nctId: 'NCT00000001',
    trialTitle: 'Test trial for triple-negative breast cancer',
    group: 'POSSIBLE_MATCH',
    criteria: [
      { id: 'age', text: 'Age 18 years or older', result: 'met' },
      { id: 'ecog', text: 'ECOG performance status 0 or 1', result: 'met' },
      { id: 'lines', text: 'At most two prior lines of therapy', result: 'unknown' },
    ],
  },
  evidence: {
    fact: 'ecog',
    quote: 'She is fully active, ECOG 0.',
    criterion: 'ECOG performance status 0 or 1',
  },
  topFact: { fact: 'EGFR_RESULT', settles: 12 },
  ledger: [
    {
      id: 'bundle',
      kind: 'bundle',
      bytesSent: 0,
      bytesReceived: 2_143_500,
      at: '2026-11-16T08:00:00.000Z',
    },
    {
      id: 'screening',
      kind: 'screening',
      bytesSent: 0,
      bytesReceived: 0,
      at: '2026-11-16T09:00:00.000Z',
    },
    { id: 'brief', kind: 'brief', bytesSent: 0, bytesReceived: 0, at: '2026-11-16T09:00:00.000Z' },
  ],
  phases: [3, 120, 250, 90, 4, 18],
};

export function fakeShowcase(data: Showcase = SHOWCASE_FIXTURE) {
  const port = { load: vi.fn(() => Promise.resolve(data)) } satisfies ShowcasePort;
  return { port };
}
