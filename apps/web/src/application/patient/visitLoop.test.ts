// Visit Loop's pure pieces: visits, the morning reminder, alerts, the agenda and the brief's agenda.
import { describe, expect, it } from 'vitest';
import type { ScreeningResults } from '../../domain';
import { rankAgenda, type AgendaContribution } from './agendaContribution';
import { parseAgenda, parseBrief, withAgenda, type Brief } from './brief';
import {
  activeAlerts,
  addIsoDays,
  addVisit,
  deleteVisit,
  dismissAlert,
  dueVisitReminders,
  editVisit,
  EMPTY_VISIT_LOOP,
  markVisitsNotified,
  nextVisit,
  parseVisitLoop,
  rescreenSummary,
  validateVisit,
  withAlerts,
  type DoorAlert,
  type VisitLoopState,
} from './visitLoop';

const AT = '2026-11-15T10:00:00.000Z';
const add = (s: VisitLoopState, date: string, id: string, extra = {}) => {
  const r = addVisit(s, { date, clinician: ' Dr.  Patel ', place: 'Clinic', ...extra }, id, AT);
  if (typeof r === 'string') throw new Error(r);
  return r;
};

describe('visits', () => {
  it('validates the date, the time and the length', () => {
    expect(validateVisit({ date: '2026-02-30', clinician: '', place: '' })).toBe('DATE_INVALID');
    expect(validateVisit({ date: '2026-12-01', time: '25:00', clinician: '', place: '' })).toBe(
      'TIME_INVALID',
    );
    expect(validateVisit({ date: '2026-12-01', clinician: 'x'.repeat(121), place: '' })).toBe(
      'TOO_LONG',
    );
    expect(validateVisit({ date: '2026-12-01', time: '', clinician: ' A  B ', place: '' })).toEqual(
      { date: '2026-12-01', clinician: 'A B', place: '' },
    );
  });

  it('adds, sorts, edits and deletes', () => {
    let s = add(EMPTY_VISIT_LOOP, '2026-12-10', 'b');
    s = add(s, '2026-11-20', 'a', { time: '09:30' });
    expect(s.visits.map((v) => v.id)).toEqual(['a', 'b']);
    expect(s.visits[1]?.clinician).toBe('Dr. Patel');
    const e = editVisit(s, 'b', { date: '2026-11-18', clinician: 'Dr. Lee', place: '' });
    if (typeof e === 'string') throw new Error(e);
    expect(e.visits.map((v) => [v.id, v.date, v.clinician])).toEqual([
      ['b', '2026-11-18', 'Dr. Lee'],
      ['a', '2026-11-20', 'Dr. Patel'],
    ]);
    expect(deleteVisit(e, 'a').visits.map((v) => v.id)).toEqual(['b']);
    expect(nextVisit(e, '2026-11-19')?.id).toBe('a');
    expect(nextVisit(e, '2026-12-01')).toBeNull();
  });

  it('reminds once, on the morning of the visit, and again after the date changes', () => {
    const s = add(EMPTY_VISIT_LOOP, '2026-11-20', 'a');
    expect(dueVisitReminders(s, '2026-11-19', 9)).toEqual([]);
    expect(dueVisitReminders(s, '2026-11-20', 6)).toEqual([]);
    expect(dueVisitReminders(s, '2026-11-20', 7).map((v) => v.id)).toEqual(['a']);
    const done = markVisitsNotified(s, ['a'], AT);
    expect(dueVisitReminders(done, '2026-11-20', 9)).toEqual([]);
    const moved = editVisit(done, 'a', { date: '2026-11-21', clinician: '', place: '' });
    if (typeof moved === 'string') throw new Error(moved);
    expect(dueVisitReminders(moved, '2026-11-21', 9).map((v) => v.id)).toEqual(['a']);
  });

  it('starts over from anything that is not a Visit Loop record', () => {
    expect(parseVisitLoop(null)).toEqual(EMPTY_VISIT_LOOP);
    expect(parseVisitLoop({ v: 2 })).toEqual(EMPTY_VISIT_LOOP);
    expect(parseVisitLoop({ v: 1, visits: 'x' }).visits).toEqual([]);
  });

  it('adds days across months and years', () => {
    expect(addIsoDays('2026-12-28', 14)).toBe('2027-01-11');
  });
});

describe('door alerts', () => {
  const alert = (therapyClass: string, expiresOn: string): DoorAlert => ({
    therapyClass,
    drug: 'x',
    closes: [],
    before: 1,
    createdAt: AT,
    expiresOn,
  });
  it('run until they expire or are dismissed; a newer one replaces the older', () => {
    let s = withAlerts(EMPTY_VISIT_LOOP, [alert('A', '2026-11-20'), alert('B', '2026-11-10')]);
    expect(activeAlerts(s, '2026-11-15').map((a) => a.therapyClass)).toEqual(['A']);
    s = withAlerts(s, [alert('A', '2026-12-01')]);
    expect(s.alerts.filter((a) => a.therapyClass === 'A')).toHaveLength(1);
    s = dismissAlert(s, 'A', AT);
    expect(activeAlerts(s, '2026-11-15')).toEqual([]);
  });
});

describe('rescreenSummary', () => {
  it('counts trials that became a Possible match', () => {
    const after = {
      trials: [
        { nctId: 'A', group: 'POSSIBLE_MATCH' },
        { nctId: 'B', group: 'POSSIBLE_MATCH' },
        { nctId: 'C', group: 'NEEDS_CONVERSATION' },
      ],
    } as unknown as ScreeningResults;
    expect(rescreenSummary({ A: 'NEEDS_CONVERSATION', B: 'POSSIBLE_MATCH' }, after, 7)).toEqual({
      rescreened: 7,
      nowPossible: 1,
    });
  });
});

describe('the agenda in the brief', () => {
  const item: AgendaContribution = {
    id: 'unknown:lvef_percent',
    kind: 'unknown',
    urgency: 1,
    messageKey: 'visitLoop.agenda.unknown',
    params: { fact: 'lvef_percent', settles: 7 },
    sourceRef: 'oneFactAway/lvef_percent',
  };
  const base: Brief = {
    v: 1,
    createdAt: AT,
    facts: [],
    trials: [],
    questions: [],
    calendar: [],
    doorChecks: [],
    bundleVersion: 6,
  };

  it('carries keys and values only, never the source references', () => {
    const b = withAgenda(base, { agenda: [item], visitDate: '2026-11-20' });
    expect(b.agenda).toEqual([
      {
        id: item.id,
        kind: 'unknown',
        urgency: 1,
        messageKey: item.messageKey,
        params: item.params,
      },
    ]);
    expect(JSON.stringify(b)).not.toContain('oneFactAway');
    expect(parseBrief(JSON.parse(JSON.stringify(b)))?.agenda).toEqual(b.agenda);
    expect(parseBrief(JSON.parse(JSON.stringify(b)))?.visitDate).toBe('2026-11-20');
  });

  it('drops decrypted items that are not shaped like agenda items', () => {
    expect(
      parseAgenda([
        { ...item, messageKey: '<script>' },
        { ...item, urgency: 9 },
        { ...item, kind: 'nope' },
        { ...item, params: { fact: { nested: true }, settles: 7 } },
      ]),
    ).toEqual([
      {
        id: item.id,
        kind: 'unknown',
        urgency: 1,
        messageKey: item.messageKey,
        params: { settles: 7 },
      },
    ]);
  });

  it('ranks by urgency first', () => {
    const urgent = { ...item, id: 'symptom:fever', kind: 'symptom' as const, urgency: 3 as const };
    expect(rankAgenda([item, urgent]).map((x) => x.id)).toEqual(['symptom:fever', item.id]);
  });
});
