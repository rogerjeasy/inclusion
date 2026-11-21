// The daily check-in reminder. Local only: a browser notification while the app is open, and a
// calendar file with a daily repeating event for when it is not. Both carry only the quiet text
// ("Time for your daily check-in"): no symptom, no condition, nothing medical (PRV-11).
import type { IsoDate } from '../../domain';
import type { PulseReminder } from './state';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const validTime = (t: string): boolean => HHMM.test(t);

/** Minutes after midnight for HH:MM, or null. */
function minutes(t: string): number | null {
  const m = HHMM.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Whether to show the reminder now: it is on, its time has come today (device clock), today has no
 * check-in yet, and it was not shown today already.
 */
export function reminderDue(
  r: PulseReminder | undefined,
  now: Date,
  today: IsoDate,
  checkedInToday: boolean,
): boolean {
  if (!r?.enabled || checkedInToday || r.lastShownOn === today) return false;
  const at = minutes(r.time);
  return at !== null && now.getHours() * 60 + now.getMinutes() >= at;
}

const escapeText = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

const stamp = (d: Date): string =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

/** An iCalendar file with one daily, repeating, floating-time event at `time` (RFC 5545). */
export function dailyReminderIcs(
  time: string,
  text: { readonly title: string; readonly body: string },
  today: IsoDate,
  now: Date,
): string {
  const t = validTime(time) ? time : '19:00';
  const start = `${today.replace(/-/g, '')}T${t.replace(':', '')}00`;
  return `${[
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Inclusion//Daily Pulse//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:inclusion-daily-pulse@inclusion.app',
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${start}`,
    'DURATION:PT5M',
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeText(text.title)}`,
    `DESCRIPTION:${escapeText(text.body)}`,
    'TRANSP:TRANSPARENT',
    'CLASS:PRIVATE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${escapeText(text.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')}\r\n`;
}
