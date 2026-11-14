// Formatting with Intl in the active language (AGENTS.md §5.4). Pure, so it is unit-tested.
import type { Language } from '../../application';

export const formatNumber = (language: Language, value: number): string =>
  new Intl.NumberFormat(language).format(value);

export const formatDate = (
  language: Language,
  iso: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' },
): string =>
  new Intl.DateTimeFormat(language, { timeZone: 'UTC', ...options }).format(new Date(iso));

/** "one" or "other": picks the singular or plural message for a count. */
export const pluralOf = (language: Language, count: number): 'one' | 'other' =>
  new Intl.PluralRules(language).select(count) === 'one' ? 'one' : 'other';

/** Bytes in the largest whole unit, e.g. "0B", "2.4MB" (narrow unit names). */
export function formatBytes(language: Language, bytes: number): string {
  const [value, unit] =
    bytes >= 1_000_000
      ? [bytes / 1_000_000, 'megabyte']
      : bytes >= 1_000
        ? [bytes / 1_000, 'kilobyte']
        : [bytes, 'byte'];
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit,
    unitDisplay: 'narrow',
    maximumFractionDigits: 1,
  }).format(value);
}
