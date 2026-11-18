import { describe, expect, it } from 'vitest';
import {
  checkImpact,
  checkTelemetry,
  counterSenderKey,
  dailyDoc,
  impactUpdate,
  latencyBucket,
  MAX_EVENTS_PER_CALL,
  nextSenderState,
  telemetryUpdate,
  type TelemetryEvent,
} from '../src/counters/counters.js';

const NOW = new Date('2026-11-18T23:59:59Z');
const event = {
  platform: 'web',
  feature: 'judge',
  route: 'ON_DEVICE',
  availability: 'available',
  latencyMs: 812,
  fallback: 'none',
} as const satisfies TelemetryEvent;
const inc = (n: number) => ({ inc: n });

describe('checkTelemetry', () => {
  it('accepts one contract event, or a batch of them', () => {
    expect(checkTelemetry(event)).toEqual([event]);
    expect(checkTelemetry({ events: [event, { ...event, feature: 'lens' }] })).toHaveLength(2);
  });

  it('rejects anything outside the closed lists, extra fields, and oversized batches', () => {
    const bad = [
      { ...event, platform: 'windows' },
      { ...event, feature: 'chat' },
      { ...event, route: 'SOMEWHERE' },
      { ...event, availability: 'maybe' },
      { ...event, fallback: 'crash' },
      { ...event, latencyMs: -1 },
      { ...event, latencyMs: Number.NaN },
      { ...event, latencyMs: '812' },
      { ...event, nctId: 'NCT01234567' },
      { ...event, prompt: 'the patient has…' },
      { platform: 'web' },
      [event],
      null,
      'web',
      { events: [] },
      { events: Array.from({ length: MAX_EVENTS_PER_CALL + 1 }, () => event) },
      { events: [event, { ...event, fallback: 'crash' }] },
      { events: [event], extra: 1 },
    ];
    for (const b of bad) expect(checkTelemetry(b)).toBeUndefined();
  });
});

describe('latencyBucket', () => {
  it('uses the contract buckets', () => {
    expect([0, 249, 250, 999, 1000, 3999, 4000, 7999, 8000, 60_000].map(latencyBucket)).toEqual([
      'lt250',
      'lt250',
      'lt1000',
      'lt1000',
      'lt4000',
      'lt4000',
      'lt8000',
      'lt8000',
      'ge8000',
      'ge8000',
    ]);
  });
});

describe('telemetryUpdate', () => {
  it('increments nested route and availability counters for the UTC day only', () => {
    const u = telemetryUpdate(
      [event, event, { ...event, route: 'RULES_ONLY', fallback: 'timeout', latencyMs: 9000 }],
      inc,
      NOW,
    );
    expect(u).toEqual({
      web: {
        judge: {
          ON_DEVICE: { none: { lt1000: { inc: 2 } } },
          RULES_ONLY: { timeout: { ge8000: { inc: 1 } } },
        },
        availability: { available: { inc: 3 } },
      },
      day: '2026-11-18',
      n: { inc: 3 },
    });
    expect(dailyDoc(NOW)).toBe('daily-2026-11-18');
  });
});

describe('impact', () => {
  it('accepts only the three events', () => {
    expect(checkImpact({ event: 'screening_run' })).toBe('screening_run');
    expect(checkImpact({ event: 'screening_run', nctId: 'NCT01234567' })).toBeUndefined();
    expect(checkImpact({ event: 'other' })).toBeUndefined();
    expect(checkImpact('screening_run')).toBeUndefined();
  });

  it('counts people in the public totals and demo sessions apart', () => {
    expect(impactUpdate('brief_shared', false, inc, NOW)).toEqual({
      totals: { brief_shared: { inc: 1 }, updatedOn: '2026-11-18' },
      daily: { brief_shared: { inc: 1 }, day: '2026-11-18' },
    });
    expect(impactUpdate('screening_run', true, inc, NOW).totals).toEqual({
      demo: { screening_run: { inc: 1 } },
      updatedOn: '2026-11-18',
    });
  });
});

describe('daily limit', () => {
  it('counts calls per account per UTC day and resets the next day', () => {
    const first = nextSenderState(undefined, NOW, 2);
    expect(first).toEqual({ day: '2026-11-18', n: 1, expireAt: new Date('2026-11-20T00:00:00Z') });
    const second = nextSenderState(first, NOW, 2);
    expect(second?.n).toBe(2);
    expect(nextSenderState(second, NOW, 2)).toBeUndefined();
    expect(nextSenderState(second, new Date('2026-11-19T00:00:01Z'), 2)?.n).toBe(1);
  });

  it('keys senders by a namespaced hash, never the account ID', () => {
    const k = counterSenderKey('telemetry', 'uid-1');
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain('uid-1');
    expect(counterSenderKey('impact', 'uid-1')).not.toBe(k);
  });
});
