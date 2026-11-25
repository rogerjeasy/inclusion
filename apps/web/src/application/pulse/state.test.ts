import { describe, expect, it } from 'vitest';
import { driftProposals, triage } from '../../domain';
import { SHIPPED_TRIAGE_PROGRAM } from './PulseProvider';
import { dailyReminderIcs, reminderDue } from './reminder';
import { samplePulse } from './samples';
import { cleanPhone, EMPTY_PULSE, parsePulse, upsertCheckIn } from './state';

describe('Daily Pulse state', () => {
  it('drops damaged check-ins and ratings instead of guessing', () => {
    const parsed = parsePulse({
      v: 1,
      checkins: [
        { date: '2026-11-21', at: 'x', ratings: { fatigue: { severity: 9, interference: 2 } } },
        { date: 'yesterday', ratings: {} },
        {
          date: '2026-11-20',
          ratings: { pain: { severity: 0 } },
          temperatureC: 120,
          weightKg: 900,
        },
        { date: '2026-11-19', ratings: {}, weightKg: 61.26 },
        null,
      ],
    });
    expect(parsed.checkins).toEqual([
      { date: '2026-11-19', at: '2026-11-19T12:00:00.000Z', ratings: {}, weightKg: 61.3 },
      { date: '2026-11-20', at: '2026-11-20T12:00:00.000Z', ratings: {} },
      { date: '2026-11-21', at: 'x', ratings: { fatigue: { interference: 2 } } },
    ]);
    expect(parsePulse({ v: 2 })).toBe(EMPTY_PULSE);
  });

  it('keeps one check-in per day: saving again replaces it', () => {
    const triageShown = { level: 'GREEN' as const, rules: [], revision: 1 };
    const one = upsertCheckIn(EMPTY_PULSE, {
      date: '2026-11-21',
      at: 'a',
      ratings: {},
      triage: triageShown,
    });
    const two = upsertCheckIn(one, {
      date: '2026-11-21',
      at: 'b',
      ratings: { pain: { severity: 1 } },
      triage: triageShown,
    });
    expect(two.checkins).toHaveLength(1);
    expect(two.checkins[0]?.at).toBe('b');
  });

  it('accepts phone numbers people type', () => {
    expect(cleanPhone(' (555) 010-0142 ')).toBe('(555) 010-0142');
    expect(cleanPhone('+1 555.010.0142')).toBe('+1 555.010.0142');
    expect(cleanPhone('call me')).toBeNull();
    expect(cleanPhone('12')).toBeNull();
  });
});

describe('daily reminder', () => {
  const at = (h: number, m: number) => new Date(2026, 10, 21, h, m);
  const on = { enabled: true, time: '19:00' };

  it('is due once a day, after its time, until the day has a check-in', () => {
    expect(reminderDue(on, at(18, 59), '2026-11-21', false)).toBe(false);
    expect(reminderDue(on, at(19, 0), '2026-11-21', false)).toBe(true);
    expect(reminderDue(on, at(20, 0), '2026-11-21', true)).toBe(false);
    expect(reminderDue({ ...on, lastShownOn: '2026-11-21' }, at(20, 0), '2026-11-21', false)).toBe(
      false,
    );
    expect(reminderDue({ ...on, enabled: false }, at(20, 0), '2026-11-21', false)).toBe(false);
    expect(reminderDue(undefined, at(20, 0), '2026-11-21', false)).toBe(false);
  });

  it('writes a daily repeating calendar event with only the quiet text', () => {
    const ics = dailyReminderIcs(
      '19:30',
      { title: 'Inclusion', body: 'Time for your daily check-in.' },
      '2026-11-21',
      new Date('2026-11-21T10:00:00Z'),
    );
    expect(ics).toContain('DTSTART:20261121T193000\r\n');
    expect(ics).toContain('RRULE:FREQ=DAILY\r\n');
    expect(ics).toContain('SUMMARY:Inclusion\r\n');
    expect(ics).not.toMatch(/fever|symptom|cancer/i);
  });
});

describe('demo history (synthetic)', () => {
  it('gives Rosa five tiring days and last night’s fever, triaged RED by the same engine', () => {
    const p = samplePulse('rosa', '2026-11-21', SHIPPED_TRIAGE_PROGRAM);
    const last = p.checkins.at(-1);
    expect(last?.date).toBe('2026-11-20');
    expect(last?.triage?.level).toBe('RED');
    expect(last?.triage?.rules[0]).toBe('fever');
    expect(triage(SHIPPED_TRIAGE_PROGRAM, p.checkins, '2026-11-20').level).toBe('RED');
    expect(driftProposals(p.checkins, '2026-11-21', 1)).toEqual([
      { fact: 'ecog', value: 2, days: 5, window: 7 },
    ]);
    expect(p.clinic?.afterHours).toBe('(555) 010-0142');
  });

  it('gives Daniel and Mei quieter weeks', () => {
    const daniel = samplePulse('daniel', '2026-11-21', SHIPPED_TRIAGE_PROGRAM);
    expect(daniel.checkins.every((c) => c.triage?.level === 'GREEN')).toBe(true);
    const mei = samplePulse('mei', '2026-11-21', SHIPPED_TRIAGE_PROGRAM);
    expect(mei.checkins.at(-1)?.triage?.rules).toEqual(['diarrhea-lasting', 'diarrhea']);
  });
});
