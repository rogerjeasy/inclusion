import { describe, expect, it } from 'vitest';
import { SAMPLE_TELEMETRY } from '../dev/samples';
import { sinceDoc } from '../infra/usage';
import { summarizeImpact, summarizeTelemetry } from './summary';

describe('summarizeTelemetry', () => {
  it('sums routes, fallbacks and latency buckets per platform and feature across days', () => {
    const s = summarizeTelemetry(SAMPLE_TELEMETRY);
    expect(s).toMatchObject({ days: 2, firstDay: '2026-11-17', lastDay: '2026-11-18', events: 15 });
    expect(s.rows).toEqual([
      {
        platform: 'web',
        feature: 'judge',
        calls: 12,
        routes: { ON_DEVICE: 9, IN_CLOUD: 0, RULES_ONLY: 3 },
        fallbacks: [
          { reason: 'unavailable', count: 2 },
          { reason: 'timeout', count: 1 },
        ],
        latency: { lt250: 2, lt1000: 7, lt4000: 2, lt8000: 0, ge8000: 1 },
      },
      {
        platform: 'android',
        feature: 'snap',
        calls: 3,
        routes: { ON_DEVICE: 3, IN_CLOUD: 0, RULES_ONLY: 0 },
        fallbacks: [{ reason: 'busy', count: 1 }],
        latency: { lt250: 0, lt1000: 0, lt4000: 2, lt8000: 1, ge8000: 0 },
      },
    ]);
    expect(s.availability.map((a) => [a.platform, a.total])).toEqual([
      ['web', 12],
      ['android', 3],
    ]);
  });

  it('ignores anything that is not a counter', () => {
    const s = summarizeTelemetry([
      { day: 'x', web: { judge: { ON_DEVICE: { none: { lt250: 'many' } } } } },
    ]);
    expect(s.rows).toEqual([]);
  });

  it('asks for the last 30 days of daily documents', () => {
    expect(sinceDoc(new Date('2026-11-18T12:00:00Z'), 30)).toBe('daily-2026-10-19');
  });
});

describe('summarizeImpact', () => {
  it('keeps demo sessions apart from the public totals', () => {
    const s = summarizeImpact(
      { screening_run: 4, demo: { screening_run: 9 }, updatedOn: '2026-11-18' },
      [
        { day: '2026-11-17', contact_tap: 1 },
        { day: '2026-11-18', screening_run: 4 },
      ],
    );
    expect(s.totals).toEqual({ screening_run: 4, brief_shared: 0, contact_tap: 0 });
    expect(s.demo.screening_run).toBe(9);
    expect(s.daily.map((d) => d.day)).toEqual(['2026-11-18', '2026-11-17']);
    expect(summarizeImpact(undefined, []).totals.screening_run).toBe(0);
  });
});
