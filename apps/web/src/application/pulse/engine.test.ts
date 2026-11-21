import program from '@inclusion/conformance/records/triage-program-1.json';
import { describe, expect, it } from 'vitest';
import {
  celsiusToFahrenheit,
  cleanTemperature,
  mergeItems,
  newestProgram,
  parseTriageProgram,
  symptomStory,
  triage,
  type CheckIn,
  type TriageProgram,
} from '../../domain';

const shipped = parseTriageProgram(program) as TriageProgram;
const day = (date: string, extra: Partial<CheckIn> = {}): CheckIn => ({
  date,
  at: `${date}T09:00:00.000Z`,
  ratings: {},
  ...extra,
});

describe('triage program parsing (fail closed to the shipped program)', () => {
  it('accepts the shipped program', () => expect(shipped?.revision).toBe(1));

  it('rejects unknown operators and a program without the fever rule', () => {
    const unknownOp = {
      ...shipped,
      rules: [...shipped.rules, { ...shipped.rules[0], when: { op: 'modelSays' } }],
    };
    expect(parseTriageProgram(unknownOp)).toBeNull();
    expect(
      parseTriageProgram({ ...shipped, rules: shipped.rules.filter((r) => r.id !== 'fever') }),
    ).toBeNull();
    expect(
      parseTriageProgram({ ...shipped, rules: [{ ...shipped.rules[0], when: null }] }),
    ).toBeNull();
    expect(parseTriageProgram('nonsense')).toBeNull();
  });

  it('only takes a newer, valid revision from the bundle', () => {
    expect(newestProgram(shipped, { ...shipped, revision: 2 }).revision).toBe(2);
    expect(newestProgram(shipped, { ...shipped, revision: 1 })).toBe(shipped);
    expect(newestProgram(shipped, { revision: 9 })).toBe(shipped);
    expect(newestProgram(shipped, undefined)).toBe(shipped);
  });
});

describe('check-in helpers', () => {
  it('keeps only plausible temperatures, to one decimal', () => {
    expect(cleanTemperature(38.44)).toBe(38.4);
    expect(cleanTemperature(100.4)).toBeNull();
    expect(cleanTemperature(Number.NaN)).toBeNull();
    expect(celsiusToFahrenheit(38)).toBe(100.4);
  });

  it('merges confirmed items: the higher rating wins', () => {
    expect(
      mergeItems({ fatigue: { severity: 2 } }, [
        { symptom: 'fatigue', attribute: 'severity', value: 1, quote: 'a bit tired' },
        { symptom: 'mouth_sores', attribute: 'severity', value: 2, quote: 'mouth sores' },
      ]),
    ).toEqual({ fatigue: { severity: 2 }, mouth_sores: { severity: 2 } });
  });

  it('uses the latest save when a day was saved twice', () => {
    const checkins = [
      day('2026-11-21', { temperatureC: 38.5, at: '2026-11-21T08:00:00.000Z' }),
      day('2026-11-21', { temperatureC: 37.0, at: '2026-11-21T20:00:00.000Z' }),
    ];
    expect(triage(shipped, checkins, '2026-11-21').level).toBe('GREEN');
  });

  it('never triages a day without a check-in', () => {
    expect(triage(shipped, [day('2026-11-20', { temperatureC: 39 })], '2026-11-21')).toEqual({
      level: 'GREEN',
      fired: [],
      revision: 1,
    });
  });

  it('counts red and amber days in the weekly story from what was shown', () => {
    const story = symptomStory(
      [
        day('2026-11-20', { triage: { level: 'AMBER', rules: ['diarrhea'], revision: 1 } }),
        day('2026-11-21', { triage: { level: 'RED', rules: ['fever'], revision: 1 } }),
        day('2026-11-01', { triage: { level: 'RED', rules: ['fever'], revision: 1 } }),
      ],
      '2026-11-21',
    );
    expect([story.red, story.amber, story.logged, story.days.length]).toEqual([1, 1, 2, 7]);
    expect(story.from).toBe('2026-11-15');
  });
});
