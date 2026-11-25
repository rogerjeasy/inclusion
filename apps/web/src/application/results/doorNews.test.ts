// Results Before the Call: the Doors tab's door news, marking the inbox opened, and the heading of
// the questions for the care team.
import { questionsHeading } from './questions';
import { doorNews, markAllSeen, markDoorsSeen, type Delivery, type ResultsVault } from './state';

const delivery = (id: string, extra: Partial<Delivery> = {}): Delivery => ({
  id,
  at: '2026-11-21T22:00:00.000Z',
  source: 'DEMO',
  label: 'Synthetic portal',
  labs: [],
  reports: [],
  backfill: 0,
  candidates: [],
  status: 'NEW',
  ...extra,
});

const added = (id: string, addedAt: string, doors?: Delivery['doors']): Delivery =>
  delivery(id, { status: 'ADDED', addedAt, ...(doors && { doors }) });

const vault = (deliveries: Delivery[], extra: Partial<ResultsVault> = {}): ResultsVault => ({
  v: 1,
  labs: [],
  reports: [],
  deliveries,
  ...extra,
});

const doors = {
  opened: [{ nctId: 'NCT3', from: 'NOT_A_MATCH' as const, to: 'POSSIBLE_MATCH' as const }],
  closed: [{ nctId: 'NCT4', from: 'POSSIBLE_MATCH' as const, to: 'NOT_A_MATCH' as const }],
  shifted: [],
  rules: [{ category: 'BLOOD_COUNT' as const, nowPass: ['NCT1', 'NCT2', 'NCT3'], nowFail: [] }],
};
const none = { opened: [], closed: [], shifted: [], rules: [] };

describe('door news for the Doors tab', () => {
  it('lists every trial whose doors moved with added results, once and sorted', () => {
    const r = vault([added('d2', '2026-11-21T22:05:00.000Z', doors), delivery('d1')]);
    expect(doorNews(r)).toEqual(['NCT1', 'NCT2', 'NCT3', 'NCT4']);
  });

  it('shows nothing for results not added, added without door changes, or without trials', () => {
    expect(doorNews(vault([delivery('d1', { doors })]))).toEqual([]);
    expect(doorNews(vault([added('d1', '2026-11-21T22:05:00.000Z', none)]))).toEqual([]);
    expect(doorNews(vault([added('d1', '2026-11-21T22:05:00.000Z')]))).toEqual([]);
  });

  it('is read once the Doors section is opened, and new door changes show again', () => {
    const r = vault([added('d1', '2026-11-21T22:05:00.000Z', doors)]);
    const seen = markDoorsSeen(r, '2026-11-21T22:06:00Z');
    expect(doorNews(seen)).toEqual([]);
    const later = {
      ...seen,
      deliveries: [added('d2', '2026-11-22T08:00:00Z', none), ...seen.deliveries],
    };
    expect(doorNews(later)).toEqual([]);
    const moved = {
      ...seen,
      deliveries: [
        added('d3', '2026-11-22T08:00:00Z', { ...none, closed: doors.closed }),
        ...seen.deliveries,
      ],
    };
    expect(doorNews(moved)).toEqual(['NCT4']);
  });

  it('clears even when this device’s clock is behind the one that added the values', () => {
    const r = vault([added('d1', '2026-11-21T22:05:00.000Z', doors)]);
    const seen = markDoorsSeen(r, '2026-11-15T10:00:00.000Z');
    expect(doorNews(seen)).toEqual([]);
    expect(seen.doorsSeenAt).toBe('2026-11-21T22:05:00.000Z');
  });

  it('compares instants, not text, so timestamps written by another platform work', () => {
    // Kotlin writes no milliseconds; as text "…22:05:00Z" sorts after "…22:05:00.500Z".
    const r = vault([added('d1', '2026-11-21T22:05:00.500Z', doors)], {
      doorsSeenAt: '2026-11-21T22:05:00Z',
    });
    expect(doorNews(r)).toHaveLength(4);
  });
});

describe('leaving the inbox', () => {
  it('marks what it showed as new as opened, and keeps held and added results', () => {
    const r = vault([
      delivery('d1'),
      delivery('d2', { status: 'HELD' }),
      added('d3', '2026-11-21T22:05:00Z', none),
    ]);
    expect(markAllSeen(r).deliveries.map((d) => d.status)).toEqual(['SEEN', 'HELD', 'ADDED']);
    const quiet = vault([delivery('d2', { status: 'HELD' })]);
    expect(markAllSeen(quiet)).toBe(quiet);
  });
});

describe('the questions heading', () => {
  const loop = (clinician: string, date = '2026-11-25') => ({
    v: 1,
    visits: [{ id: 'v1', date, clinician, place: '', createdAt: '2026-11-20T10:00:00Z' }],
    afterVisits: [],
    alerts: [],
  });

  it('names the clinician of the next visit', () => {
    expect(questionsHeading(loop('  Dr.   Patel '), '2026-11-21')).toEqual({
      key: 'inbox.questions.titleFor',
      params: { name: 'Dr. Patel' },
    });
  });

  it('says "your care team" without a visit, a past one, or a visit with no name', () => {
    const team = { key: 'inbox.questions.title', params: {} };
    expect(questionsHeading(undefined, '2026-11-21')).toEqual(team);
    expect(questionsHeading(loop('Dr. Patel', '2026-11-01'), '2026-11-21')).toEqual(team);
    expect(questionsHeading(loop('  '), '2026-11-21')).toEqual(team);
  });

  it('cuts a very long name', () => {
    const h = questionsHeading(loop('A'.repeat(100)), '2026-11-21');
    expect(String(h.params.name)).toHaveLength(60);
    expect(String(h.params.name).endsWith('…')).toBe(true);
  });
});
