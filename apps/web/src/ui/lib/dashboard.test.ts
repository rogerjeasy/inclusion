import {
  donutSegments,
  greetingKey,
  groupCounts,
  journeyProgress,
  journeySteps,
} from './dashboard';

const empty = { sources: 0, facts: 0, toReview: 0, conflicts: 0, screened: false, shared: false };

describe('greetingKey', () => {
  it('follows the local hour', () => {
    expect(greetingKey(6)).toBe('dash.morning');
    expect(greetingKey(11)).toBe('dash.morning');
    expect(greetingKey(12)).toBe('dash.afternoon');
    expect(greetingKey(17)).toBe('dash.afternoon');
    expect(greetingKey(18)).toBe('dash.evening');
    expect(greetingKey(2)).toBe('dash.evening');
  });
});

describe('journeySteps', () => {
  it('starts at adding records', () => {
    expect(journeySteps(empty).map((s) => s.status)).toEqual([
      'current',
      'later',
      'later',
      'later',
    ]);
  });
  it('asks to review facts while any are unconfirmed or in conflict', () => {
    const s = journeySteps({ ...empty, sources: 1, facts: 12, toReview: 3 });
    expect(s.map((x) => x.status)).toEqual(['done', 'current', 'later', 'later']);
    const c = journeySteps({ ...empty, sources: 1, facts: 12, conflicts: 1 });
    expect(c[1]?.status).toBe('current');
  });
  it('marks each step done on its own evidence', () => {
    const s = journeySteps({ ...empty, sources: 1, facts: 12, screened: true, shared: true });
    expect(s.every((x) => x.status === 'done')).toBe(true);
    expect(journeyProgress(s)).toBe(1);
  });
  it('keeps one current step even when a later one is done', () => {
    const s = journeySteps({ ...empty, sources: 1, facts: 5, toReview: 2, screened: true });
    expect(s.map((x) => x.status)).toEqual(['done', 'current', 'done', 'later']);
    expect(journeyProgress(s)).toBe(0.5);
  });
});

describe('groupCounts and donutSegments', () => {
  const trials = [
    { group: 'POSSIBLE_MATCH' as const },
    { group: 'NOT_A_MATCH' as const },
    { group: 'NOT_A_MATCH' as const },
    { group: 'POSSIBLE_MATCH' as const },
  ];
  it('lists every group in a fixed order', () => {
    expect(groupCounts(trials)).toEqual([
      { group: 'POSSIBLE_MATCH', count: 2 },
      { group: 'NEEDS_CONVERSATION', count: 0 },
      { group: 'NOT_A_MATCH', count: 2 },
    ]);
  });
  it('splits the circle by share and skips empty groups', () => {
    const segs = donutSegments(groupCounts(trials), 100);
    expect(segs).toEqual([
      { group: 'POSSIBLE_MATCH', dash: '50 50', offset: 0 },
      { group: 'NOT_A_MATCH', dash: '50 50', offset: -50 },
    ]);
  });
  it('draws nothing without results', () => {
    expect(donutSegments(groupCounts([]), 100)).toEqual([]);
  });
});
