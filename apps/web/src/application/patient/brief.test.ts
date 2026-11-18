import { describe, expect, it } from 'vitest';
import type { ScreeningResults, TrialResult } from '../../domain';
import { careTeamQuestions, parseReply, validAnswer } from './brief';
import { isAmended, watchChanges } from './state';
import { fakeProgram } from '../../test/fakePrograms';

const trial = (
  nctId: string,
  group: TrialResult['group'],
  open: { facts: string[]; unknown: string[]; soft?: boolean }[],
): TrialResult => ({
  nctId,
  group,
  criteria: open.map((o, i) => ({
    id: `c${i}`,
    source: o.soft ? 'SOFT' : 'HARD',
    kind: 'INCLUSION',
    key: true,
    rescreened: false,
    truth: 'UNKNOWN',
    outcome: 'OPEN',
    facts: o.facts,
    unknownFacts: o.unknown,
    unknownReasons: ['FACT_MISSING'],
    span: 's',
  })),
  reasons: [],
  openKey: open.map((_, i) => `c${i}`),
  openOther: [],
  distanceKm: null,
  sitesInRadius: 0,
  nearestSite: null,
  notYetChecked: false,
});

describe('care team questions', () => {
  it('puts settling facts first, then facts open in the most trials, skipping known facts', () => {
    const results: ScreeningResults = {
      trials: [
        trial('NCT1', 'NEEDS_CONVERSATION', [
          { facts: ['ecog'], unknown: ['ecog'] },
          { facts: ['pdl1_tps_percent', 'age_years'], unknown: [], soft: true },
        ]),
        trial('NCT2', 'NEEDS_CONVERSATION', [
          { facts: ['pdl1_tps_percent'], unknown: [], soft: true },
        ]),
        trial('NCT3', 'NOT_A_MATCH', [{ facts: ['lvef_percent'], unknown: ['lvef_percent'] }]),
      ],
      ranking: [],
      excluded: [],
      shortlist: [],
    };
    const q = careTeamQuestions(
      results,
      [{ fact: 'ecog', settles: 1, score: 1, trials: ['NCT1'] }],
      new Set(['age_years']),
    );
    expect(q).toEqual([
      { fact: 'ecog', settles: 1 },
      { fact: 'pdl1_tps_percent', settles: 0, openIn: 2 },
    ]);
  });
});

describe('care team answers (CARE-03)', () => {
  it('keeps only answers that fit the fact catalog', () => {
    expect(validAnswer({ fact: 'ecog', value: 1 })).toEqual({ fact: 'ecog', value: 1 });
    expect(validAnswer({ fact: 'ecog', value: 9 })).toBeNull();
    expect(validAnswer({ fact: 'ecog', value: 1.5 })).toBeNull();
    expect(validAnswer({ fact: 'her2_status', value: 'LOW' })?.value).toBe('LOW');
    expect(validAnswer({ fact: 'her2_status', value: 'MAYBE' })).toBeNull();
    expect(validAnswer({ fact: 'not_a_fact', value: 1 })).toBeNull();
    expect(validAnswer({ fact: 'prior_therapy_classes', value: 'ADC' })).toBeNull();
  });

  it('parses a reply defensively', () => {
    const r = parseReply({
      v: 1,
      answers: [
        { fact: 'ecog', value: 0 },
        { fact: 'x', value: 1 },
      ],
      note: ' ok ',
      answeredAt: 'now',
    });
    expect(r?.answers).toEqual([{ fact: 'ecog', value: 0 }]);
    expect(parseReply({ v: 2, answers: [] })).toBeNull();
    expect(parseReply('nope')).toBeNull();
  });
});

describe('Amendment Watch (TRI-06)', () => {
  it('reports doors that opened, open trials that closed, and new trials that fit', () => {
    const changes = watchChanges(
      { A: 'NOT_A_MATCH', B: 'POSSIBLE_MATCH', C: 'NEEDS_CONVERSATION', F: 'NOT_A_MATCH' },
      {
        A: 'NEEDS_CONVERSATION',
        B: 'NEEDS_CONVERSATION',
        C: 'POSSIBLE_MATCH',
        D: 'POSSIBLE_MATCH',
        E: 'NOT_A_MATCH',
        F: 'NOT_A_MATCH',
      },
      3,
      't',
    );
    expect(changes.map((c) => [c.nctId, c.from, c.to, c.direction])).toEqual([
      ['A', 'NOT_A_MATCH', 'NEEDS_CONVERSATION', 'OPENED'],
      ['C', 'NEEDS_CONVERSATION', 'POSSIBLE_MATCH', 'OPENED'],
      ['D', 'NEW', 'POSSIBLE_MATCH', 'OPENED'],
      ['B', 'POSSIBLE_MATCH', 'NEEDS_CONVERSATION', 'CLOSED'],
    ]);
    expect(watchChanges(undefined, { A: 'POSSIBLE_MATCH' }, 1, 't')).toEqual([]);
  });

  it('watches saved trials in every direction, and amendments that kept the group', () => {
    const amended = fakeProgram('S', {
      diff: {
        fromVersion: 2,
        changed: ['h2'],
        changedOn: '2026-12-09',
        changes: [{ criterionId: 'h2', kind: 'CHANGED', before: 'ECOG 0', after: 'ECOG 0-1' }],
        sitesChanged: 2,
      },
    });
    const programs = new Map([
      ['S', amended],
      ['T', fakeProgram('T', { diff: { fromVersion: 2, changed: ['h1'] } })],
      ['U', fakeProgram('U')],
    ]);
    const changes = watchChanges(
      { S: 'NOT_A_MATCH', T: 'NOT_A_MATCH', U: 'POSSIBLE_MATCH', V: 'POSSIBLE_MATCH' },
      { S: 'NOT_A_MATCH', T: 'NOT_A_MATCH', U: 'NOT_A_MATCH', V: 'POSSIBLE_MATCH' },
      3,
      't',
      { programs, saved: ['S'] },
    );
    expect(changes).toEqual([
      {
        nctId: 'U',
        from: 'POSSIBLE_MATCH',
        to: 'NOT_A_MATCH',
        bundleVersion: 3,
        at: 't',
        direction: 'CLOSED',
      },
      {
        nctId: 'S',
        from: 'NOT_A_MATCH',
        to: 'NOT_A_MATCH',
        bundleVersion: 3,
        at: 't',
        direction: 'SAME',
        amended: true,
        changedOn: '2026-12-09',
        sitesChanged: 2,
      },
    ]);
  });

  it('knows when a program amended its rules or sites', () => {
    expect(isAmended(fakeProgram('A'))).toBe(false);
    expect(isAmended(fakeProgram('A', { diff: { fromVersion: 1, changed: [] } }))).toBe(false);
    expect(
      isAmended(fakeProgram('A', { diff: { fromVersion: 1, changed: [], sitesChanged: 1 } })),
    ).toBe(true);
  });
});
