// Eligibility Calendar reminders (MAT-07). A reminder is kept in the vault with the trial and the
// earliest date; it shows in the app on that day and, when the browser allows notifications, as a
// notification whose text carries no medical detail. The calendar file (.ics) the person can save
// carries only the date and the same quiet text: no trial, no condition, no NCT ID.
import type { IsoDate } from '../../domain';

export interface Reminder {
  readonly nctId: string;
  /** The earliest possible date (Eligibility Calendar), YYYY-MM-DD. */
  readonly date: IsoDate;
  readonly createdAt: string;
  /** When the person was notified (in the app or by the browser); then it isn't repeated. */
  readonly notifiedAt?: string;
}

export const MAX_REMINDERS = 20;

export function hasReminder(list: readonly Reminder[], nctId: string): boolean {
  return list.some((r) => r.nctId === nctId);
}

/** Adds a reminder for a trial, or removes it if there already is one. */
export function toggleReminder(
  list: readonly Reminder[],
  nctId: string,
  date: IsoDate,
  at: string,
): Reminder[] {
  if (hasReminder(list, nctId)) return list.filter((r) => r.nctId !== nctId);
  return [...list, { nctId, date, createdAt: at }]
    .sort((a, b) => a.date.localeCompare(b.date) || a.nctId.localeCompare(b.nctId))
    .slice(0, MAX_REMINDERS);
}

/** Reminders whose day has come (local date) and that have not been notified yet. */
export function dueReminders(list: readonly Reminder[], today: IsoDate): Reminder[] {
  return list.filter((r) => r.date <= today && r.notifiedAt === undefined);
}

/** Reminders whose day has come, notified or not (shown in the app until dismissed). */
export function arrivedReminders(list: readonly Reminder[], today: IsoDate): Reminder[] {
  return list.filter((r) => r.date <= today);
}

export function markNotified(list: readonly Reminder[], ids: readonly string[], at: string) {
  return list.map((r) => (ids.includes(r.nctId) && !r.notifiedAt ? { ...r, notifiedAt: at } : r));
}

// ---------- iCalendar (RFC 5545) ----------

/** RFC 5545 TEXT escaping. */
function escapeText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets (UTF-8), continuing with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let current = '';
  for (const ch of line) {
    if (bytes.encode(current + ch).length > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = ch;
    } else current += ch;
  }
  out.push(current);
  return out.join('\r\n ');
}

const compact = (d: IsoDate): string => d.replace(/-/g, '');

function nextDay(d: IsoDate): string {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, day + 1));
  return t.toISOString().slice(0, 10).replace(/-/g, '');
}

function stamp(at: Date): string {
  return at
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/**
 * A calendar file with one all-day event per distinct date, each with a 9:00 alert. `title` and
 * `body` are the quiet, translated texts; nothing else about the person or the trial is written.
 */
export function reminderIcs(
  dates: readonly IsoDate[],
  text: { readonly title: string; readonly body: string },
  now: Date,
): string {
  const unique = [...new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Inclusion//Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const d of unique) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:inclusion-reminder-${compact(d)}@inclusion.app`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(d)}`,
      `DTEND;VALUE=DATE:${nextDay(d)}`,
      `SUMMARY:${escapeText(text.title)}`,
      `DESCRIPTION:${escapeText(text.body)}`,
      'TRANSP:TRANSPARENT',
      'CLASS:PRIVATE',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER;RELATED=START:PT9H',
      `DESCRIPTION:${escapeText(text.title)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
