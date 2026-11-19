// REC-10: when records disagree, the most recent record is suggested, the person's choice is kept
// with the values they did not pick, and the Oncologist Brief asks the care team which is right.
import { describe, expect, it } from 'vitest';
import {
  confirmFact,
  forge,
  resolveConflict,
  suggestedValue,
  type Candidate,
} from '../../records/facts';
import { screen as screenTrials } from '../../domain';
import { buildBrief, briefDisputes } from './brief';
import { fakeProgram } from '../../test/fakePrograms';

const her2 = (value: string, date: string): Candidate => ({
  id: 'her2_status',
  value,
  method: 'DETERMINISTIC',
  source: { document: 'PATHOLOGY_REPORT', date, quote: `HER2: ${value}` },
});
const AT = '2026-11-15T10:00:00.000Z';

describe('Contradiction Detector (REC-10)', () => {
  const store = forge(
    {},
    [her2('NEGATIVE', '2024-05-01'), her2('LOW', '2026-03-14'), her2('NEGATIVE', '2025-01-10')],
    AT,
  );

  it('shows every value with its date, and suggests the most recent biopsy', () => {
    const f = store.her2_status;
    expect(f?.conflicts?.map((c) => c.value)).toEqual(['NEGATIVE']);
    expect(f && suggestedValue(f)).toMatchObject({ value: 'LOW', source: { date: '2026-03-14' } });
  });

  it('keeps the values the person did not pick after they choose', () => {
    const chosen = resolveConflict(store, 'her2_status', her2('LOW', '2026-03-14'), AT);
    expect(chosen.her2_status).toMatchObject({ status: 'CONFIRMED', value: 'LOW' });
    expect(chosen.her2_status?.conflicts).toBeUndefined();
    expect(chosen.her2_status?.disputed?.map((c) => c.value)).toEqual(['NEGATIVE']);
  });

  it('puts the disagreement and its question on the brief', () => {
    const chosen = resolveConflict(store, 'her2_status', her2('LOW', '2026-03-14'), AT);
    expect(briefDisputes(chosen)).toEqual([
      {
        fact: 'her2_status',
        current: 'LOW',
        values: [
          { value: 'LOW', source: 'PATHOLOGY_REPORT', date: '2026-03-14' },
          { value: 'NEGATIVE', source: 'PATHOLOGY_REPORT', date: '2025-01-10' },
        ],
      },
    ]);
    const programs = [fakeProgram('NCT1')];
    const results = screenTrials({
      facts: {},
      trials: programs,
      profile: null,
      verdicts: {},
      now: '2026-11-15',
    });
    const brief = buildBrief({
      facts: chosen,
      results,
      programs,
      impacts: [],
      calendar: [],
      doorChecks: [],
      createdAt: AT,
      bundleVersion: 1,
    });
    expect(brief.questions[0]).toEqual({ fact: 'her2_status', settles: 0, disputed: true });
    expect(brief.disputes?.[0]?.fact).toBe('her2_status');
  });
});

describe('a confirmed value meets a newer record that disagrees', () => {
  it('keeps the confirmed value as a conflict instead of dropping it', () => {
    const confirmed = confirmFact(
      forge({}, [her2('NEGATIVE', '2025-01-10')], AT),
      'her2_status',
      AT,
    );
    const next = forge(confirmed, [her2('LOW', '2026-03-14')], AT);
    expect(next.her2_status).toMatchObject({ status: 'EXTRACTED', value: 'LOW' });
    expect(next.her2_status?.conflicts?.map((c) => c.value)).toEqual(['NEGATIVE']);
  });

  it('keeps the confirmation when the newer record agrees', () => {
    const confirmed = confirmFact(forge({}, [her2('LOW', '2025-01-10')], AT), 'her2_status', AT);
    const next = forge(confirmed, [her2('LOW', '2026-03-14')], AT);
    expect(next.her2_status).toMatchObject({ status: 'CONFIRMED', value: 'LOW' });
    expect(next.her2_status?.conflicts).toBeUndefined();
  });
});
