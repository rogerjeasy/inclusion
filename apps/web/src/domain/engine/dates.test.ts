import {
  addDays,
  addMonths,
  formatIsoDate,
  fromEpochDay,
  parseIsoDate,
  toEpochDay,
  wholeMonthsBetween,
  type CivilDate,
} from './dates';

const d = (s: string): CivilDate => {
  const p = parseIsoDate(s);
  if (!p) throw new Error(`bad test date ${s}`);
  return p;
};

describe('civil dates', () => {
  it('parses only real calendar dates', () => {
    expect(parseIsoDate('2026-11-20')).toEqual({ y: 2026, m: 11, d: 20 });
    expect(parseIsoDate('2028-02-29')).not.toBeNull();
    for (const bad of [
      '2026-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-04-31',
      '26-11-20',
      '2026-11-20T00:00',
      '',
      20261120,
      null,
    ]) {
      expect(parseIsoDate(bad)).toBeNull();
    }
  });

  it('round-trips every day across four centuries through the epoch-day form', () => {
    for (let z = toEpochDay(d('1900-01-01')); z <= toEpochDay(d('2300-12-31')); z += 1) {
      expect(toEpochDay(fromEpochDay(z))).toBe(z);
    }
    expect(toEpochDay(d('1970-01-01'))).toBe(0);
    expect(toEpochDay(d('2000-03-01'))).toBe(11017);
  });

  it('adds days across month, year and leap-day boundaries', () => {
    expect(formatIsoDate(addDays(d('2026-11-05'), 28))).toBe('2026-12-03');
    expect(formatIsoDate(addDays(d('2026-12-31'), 1))).toBe('2027-01-01');
    expect(formatIsoDate(addDays(d('2028-02-28'), 1))).toBe('2028-02-29');
    expect(formatIsoDate(addDays(d('2026-03-01'), -1))).toBe('2026-02-28');
  });

  it('adds calendar months, clamping to the end of a shorter month', () => {
    expect(formatIsoDate(addMonths(d('2026-01-31'), 1))).toBe('2026-02-28');
    expect(formatIsoDate(addMonths(d('2028-01-31'), 1))).toBe('2028-02-29');
    expect(formatIsoDate(addMonths(d('2026-08-31'), -6))).toBe('2026-02-28');
    expect(formatIsoDate(addMonths(d('2026-11-20'), 14))).toBe('2028-01-20');
  });

  it('counts whole months, rounding down', () => {
    expect(wholeMonthsBetween(d('2026-10-02'), d('2026-11-20'))).toBe(1);
    expect(wholeMonthsBetween(d('2026-10-21'), d('2026-11-20'))).toBe(0);
    expect(wholeMonthsBetween(d('2026-01-31'), d('2026-02-28'))).toBe(1);
    expect(wholeMonthsBetween(d('2024-03-12'), d('2026-11-20'))).toBe(32);
    expect(wholeMonthsBetween(d('2026-11-20'), d('2026-10-02'))).toBe(-1);
  });
});
