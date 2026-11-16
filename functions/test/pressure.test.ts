import { describe, expect, it } from 'vitest';
import { PRESSURE_METHOD } from '@inclusion/schema/pressure';
import { checkReport, mayReport, senderKey, totalsUpdate } from '../src/pressure/report';

describe('checkReport', () => {
  it('accepts exactly one known category and the current method', () => {
    expect(checkReport({ category: 'BIOMARKER', method: PRESSURE_METHOD })).toEqual({
      ok: true,
      category: 'BIOMARKER',
    });
  });

  it('rejects anything else, so no other data can reach the totals', () => {
    expect(checkReport(null)).toMatchObject({ ok: false, reason: 'SHAPE' });
    expect(checkReport([])).toMatchObject({ ok: false, reason: 'SHAPE' });
    expect(checkReport({ category: 'BIOMARKER' })).toMatchObject({ ok: false, reason: 'SHAPE' });
    expect(checkReport({ category: 'BIOMARKER', method: PRESSURE_METHOD, age: 52 })).toMatchObject({
      ok: false,
      reason: 'SHAPE',
    });
    expect(checkReport({ category: 'BIOMARKER', method: 'old' })).toMatchObject({
      ok: false,
      reason: 'METHOD',
    });
    expect(checkReport({ category: 'counts.x', method: PRESSURE_METHOD })).toMatchObject({
      ok: false,
      reason: 'CATEGORY',
    });
  });
});

describe('totalsUpdate', () => {
  it('increments the total and one category, with a day-precision date only', () => {
    const u = totalsUpdate(
      'BRAIN_METASTASES',
      (n) => ({ inc: n }),
      new Date('2026-11-16T21:05:00Z'),
    );
    expect(u).toEqual({
      method: PRESSURE_METHOD,
      n: { inc: 1 },
      counts: { BRAIN_METASTASES: { inc: 1 } },
      updatedOn: '2026-11-16',
    });
  });
});

describe('sender limits', () => {
  it('allows one report per interval', () => {
    const today = new Date('2026-11-16T12:00:00Z');
    expect(mayReport(undefined, today)).toBe(true);
    expect(mayReport('2026-11-16', today)).toBe(false);
    expect(mayReport('2026-11-10', today)).toBe(false);
    expect(mayReport('2026-11-09', today)).toBe(true);
    expect(mayReport('garbage', today)).toBe(true);
  });

  it('keys senders by a stable hash, never the account ID itself', () => {
    expect(senderKey('alice')).toMatch(/^[0-9a-f]{64}$/);
    expect(senderKey('alice')).toBe(senderKey('alice'));
    expect(senderKey('alice')).not.toBe(senderKey('bob'));
    expect(senderKey('alice')).not.toContain('alice');
  });
});
