import { describe, expect, it } from 'vitest';
import {
  arrivedReminders,
  dueReminders,
  markNotified,
  reminderIcs,
  toggleReminder,
  type Reminder,
} from './reminders';

const text = { title: 'Inclusion has an update', body: 'Open Inclusion to see it.' };

describe('Eligibility Calendar reminders (MAT-07)', () => {
  it('toggles a reminder per trial, sorted by date', () => {
    let list: Reminder[] = [];
    list = toggleReminder(list, 'NCT2', '2026-12-03', 't');
    list = toggleReminder(list, 'NCT1', '2026-11-30', 't');
    expect(list.map((r) => r.nctId)).toEqual(['NCT1', 'NCT2']);
    list = toggleReminder(list, 'NCT1', '2026-11-30', 't');
    expect(list.map((r) => r.nctId)).toEqual(['NCT2']);
  });

  it('is due on its day, once', () => {
    const list = toggleReminder([], 'NCT1', '2026-12-03', 't');
    expect(dueReminders(list, '2026-12-02')).toEqual([]);
    expect(dueReminders(list, '2026-12-03').map((r) => r.nctId)).toEqual(['NCT1']);
    const notified = markNotified(list, ['NCT1'], 'now');
    expect(dueReminders(notified, '2026-12-05')).toEqual([]);
    expect(arrivedReminders(notified, '2026-12-05')).toHaveLength(1);
  });
});

describe('calendar file', () => {
  const ics = reminderIcs(
    ['2026-12-31', '2026-12-03', '2026-12-03'],
    text,
    new Date('2026-11-18T10:00:00Z'),
  );

  it('is a valid iCalendar file with one all-day event per date and a morning alert', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261203\r\nDTEND;VALUE=DATE:20261204');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101');
    expect(ics).toContain('TRIGGER;RELATED=START:PT9H');
    expect(ics).toContain('DTSTAMP:20261118T100000Z');
  });

  it('carries only the quiet text: no trial, no NCT ID, no medical words', () => {
    const fields = ics
      .split('\r\n')
      .filter((l) => /^(SUMMARY|DESCRIPTION)/.test(l))
      .map((l) => l.split(':').slice(1).join(':'));
    expect(new Set(fields)).toEqual(new Set([text.title, text.body.replace(/,/g, '\\,')]));
    expect(ics).not.toMatch(/NCT\d/);
  });

  it('escapes and folds long lines', () => {
    const long = reminderIcs(
      ['2026-12-03'],
      { title: 'a, b; c', body: 'x'.repeat(200) },
      new Date(0),
    );
    expect(long).toContain('SUMMARY:a\\, b\\; c');
    for (const line of long.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
