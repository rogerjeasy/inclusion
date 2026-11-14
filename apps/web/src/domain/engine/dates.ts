// Civil-date arithmetic on ISO dates (YYYY-MM-DD), with no time zones and no clock.
// Implemented from first principles (days-from-civil) so the Kotlin and Swift engines can
// reproduce it exactly; `Date` is deliberately not used.

/** An ISO-8601 calendar date, `YYYY-MM-DD`. */
export type IsoDate = string;

export interface CivilDate {
  readonly y: number;
  readonly m: number; // 1–12
  readonly d: number; // 1–31
}

/** A time window from predicates-1: exactly one of days or months. */
export type Window = { readonly days: number } | { readonly months: number };

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function daysInMonth(y: number, m: number): number {
  if (m === 2) return isLeap(y) ? 29 : 28;
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
}

/** Parses a strict ISO date. Returns null for anything malformed or impossible (2026-02-30). */
export function parseIsoDate(s: unknown): CivilDate | null {
  if (typeof s !== 'string') return null;
  const match = ISO.exec(s);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function isIsoDate(s: unknown): s is IsoDate {
  return parseIsoDate(s) !== null;
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

export function formatIsoDate(c: CivilDate): IsoDate {
  return `${pad(c.y, 4)}-${pad(c.m, 2)}-${pad(c.d, 2)}`;
}

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
export function toEpochDay(c: CivilDate): number {
  const y = c.m <= 2 ? c.y - 1 : c.y;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = c.m > 2 ? c.m - 3 : c.m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + c.d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromEpochDay(z0: number): CivilDate {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

export function addDays(c: CivilDate, days: number): CivilDate {
  return fromEpochDay(toEpochDay(c) + days);
}

/** Adds calendar months; the day is clamped to the end of a shorter month (Jan 31 + 1 = Feb 28/29). */
export function addMonths(c: CivilDate, months: number): CivilDate {
  const index = c.y * 12 + (c.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = index - y * 12 + 1;
  return { y, m, d: Math.min(c.d, daysInMonth(y, m)) };
}

export function addWindow(c: CivilDate, w: Window, sign: 1 | -1 = 1): CivilDate {
  return 'days' in w ? addDays(c, sign * w.days) : addMonths(c, sign * w.months);
}

export function compareDates(a: CivilDate, b: CivilDate): number {
  return toEpochDay(a) - toEpochDay(b);
}

/** Whole calendar months from `from` to `to` (floor); negative when `to` is earlier. */
export function wholeMonthsBetween(from: CivilDate, to: CivilDate): number {
  if (compareDates(to, from) < 0) return -wholeMonthsBetween(to, from);
  let months = (to.y - from.y) * 12 + (to.m - from.m);
  if (compareDates(addMonths(from, months), to) > 0) months -= 1;
  return months;
}
