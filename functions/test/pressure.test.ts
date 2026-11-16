import { describe, expect, it } from 'vitest';
import { PRESSURE_METHOD } from '@inclusion/schema/pressure';
import { checkReport, totalsUpdate } from '../src/pressure/report';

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
