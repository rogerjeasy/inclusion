import { formatBytes, formatDate, formatNumber, pluralOf } from './format';

describe('format', () => {
  it('formats numbers in the active language', () => {
    expect(formatNumber('en', 12000)).toBe('12,000');
    expect(formatNumber('de', 12000)).toBe('12.000');
  });

  it('formats dates in the active language, independent of the device time zone', () => {
    expect(formatDate('en', '2026-12-03')).toBe('December 3');
    expect(formatDate('fr', '2026-12-03')).toBe('3 décembre');
  });

  it('picks singular or plural by the language’s rules', () => {
    expect(pluralOf('en', 1)).toBe('one');
    expect(pluralOf('en', 2)).toBe('other');
    expect(pluralOf('fr', 0)).toBe('one');
  });

  it('shows bytes in the largest whole unit', () => {
    expect(formatBytes('en', 0)).toBe('0B');
    expect(formatBytes('en', 2_400_000)).toBe('2.4MB');
    expect(formatBytes('de', 1_500)).toBe('1,5 kB');
  });
});
