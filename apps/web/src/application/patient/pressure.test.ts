import type { ScreeningResults, TrialResult } from '../../domain';
import { pressureDue, pressureReport, screeningBlocker } from './pressure';

const failing = (nctId: string, facts: string[], group: TrialResult['group'] = 'NOT_A_MATCH') =>
  ({
    nctId,
    group,
    criteria: [
      {
        id: 'c',
        source: 'HARD',
        kind: 'EXCLUSION',
        key: true,
        rescreened: false,
        truth: 'TRUE',
        outcome: 'FAIL',
        facts,
        unknownFacts: [],
        unknownReasons: [],
        span: 's',
      },
    ],
    reasons: ['c'],
    openKey: [],
    openOther: [],
    distanceKm: null,
    sitesInRadius: 0,
    nearestSite: null,
    notYetChecked: false,
  }) as TrialResult;

const results = (trials: TrialResult[]): ScreeningResults => ({
  trials,
  ranking: [],
  excluded: [],
  shortlist: [],
});

describe('screeningBlocker', () => {
  it('counts only trials that are not a match', () => {
    expect(
      screeningBlocker(
        results([
          failing('A', ['prior_lines_metastatic']),
          failing('B', ['prior_therapy_classes']),
          failing('C', ['ecog']),
          failing('D', ['ecog'], 'NEEDS_CONVERSATION'),
          failing('E', ['ecog'], 'NEEDS_CONVERSATION'),
        ]),
      ),
    ).toBe('PRIOR_TREATMENT');
    expect(screeningBlocker(results([]))).toBeNull();
  });
});

describe('pressureReport', () => {
  it('randomizes the true category on the device', () => {
    const r = results([failing('A', ['brain_mets_status'])]);
    expect(pressureReport(r, () => 0)?.send).toBe('BRAIN_METASTASES');
    const seq = [0.99, 0];
    expect(pressureReport(r, () => seq.shift() ?? 0)?.send).not.toBe('BRAIN_METASTASES');
    expect(pressureReport(results([]), () => 0)).toBeNull();
  });

  it('keeps one permanent answer per true category, so repeat reports leak nothing new', () => {
    const r = results([failing('A', ['brain_mets_status'])]);
    const seq = [0.99, 0];
    const first = pressureReport(r, () => seq.shift() ?? 0);
    expect(first?.memo).toEqual({ BRAIN_METASTASES: first?.send });
    // Fresh randomness would now keep the truth; the kept answer is sent instead.
    const again = pressureReport(r, () => 0, first?.memo);
    expect(again?.send).toBe(first?.send);
    expect(again?.send).not.toBe('BRAIN_METASTASES');
  });
});

describe('pressureDue', () => {
  const now = new Date('2026-11-16T12:00:00Z');
  it('needs opt-in, never runs in a demo, and waits a week between reports', () => {
    expect(pressureDue(false, undefined, false, now)).toBe(false);
    expect(pressureDue(true, undefined, true, now)).toBe(false);
    expect(pressureDue(true, undefined, false, now)).toBe(true);
    expect(pressureDue(true, '2026-11-12T12:00:00Z', false, now)).toBe(false);
    expect(pressureDue(true, '2026-11-09T12:00:00Z', false, now)).toBe(true);
  });
});
