import { describe, expect, it } from 'vitest';
import type { CheckIn } from '../../domain';
import { pulseDays, sharedPulseDays } from './pulseShare';

const checkIn = (date: string, over: Partial<CheckIn> = {}): CheckIn => ({
  date,
  at: `${date}T19:00:00.000Z`,
  ratings: { mouth_sores: { severity: 3, frequency: 2 }, fatigue: { severity: 1 } },
  ...over,
});

describe('Daily Pulse shared with the circle', () => {
  it('shares each day’s level and worst ratings, never the patient’s words', () => {
    const days = pulseDays(
      [
        checkIn('2026-11-15', {
          temperatureC: 38.4,
          note: 'mouth sores, felt hot last night',
          items: [
            { symptom: 'mouth_sores', attribute: 'severity', value: 3, quote: 'mouth sores' },
          ],
          triage: { level: 'RED', rules: ['fever'], revision: 1 },
        }),
      ],
      '2026-11-15',
    );
    expect(days).toEqual({
      '2026-11-15': { level: 'RED', worst: { mouth_sores: 3, fatigue: 1 }, temperatureC: 38.4 },
    });
    expect(JSON.stringify(days)).not.toContain('felt hot');
    expect(JSON.stringify(days)).not.toContain('quote');
  });

  it('keeps only the last 14 days, and the newest check-in of a day', () => {
    const days = pulseDays(
      [
        checkIn('2026-10-20'),
        checkIn('2026-11-10', { ratings: {} }),
        checkIn('2026-11-10', {
          at: '2026-11-10T21:00:00.000Z',
          ratings: { pain: { severity: 2 } },
        }),
      ],
      '2026-11-15',
    );
    expect(Object.keys(days)).toEqual(['2026-11-10']);
    expect(days['2026-11-10']).toEqual({ worst: { pain: 2 } });
  });

  it('reads shared days strictly, newest first', () => {
    expect(
      sharedPulseDays({
        '2026-11-14': { worst: {} },
        '2026-11-15': { level: 'AMBER', worst: { pain: 2 } },
        '2026-11-13': { level: 'PURPLE', worst: {} },
        '2026-11-12': { worst: { pain: 9 } },
      }),
    ).toEqual([
      { date: '2026-11-15', day: { level: 'AMBER', worst: { pain: 2 } } },
      { date: '2026-11-14', day: { worst: {} } },
    ]);
  });
});
