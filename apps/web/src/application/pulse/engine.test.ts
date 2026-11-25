import program from '@inclusion/conformance/records/triage-program-1.json';
import { describe, expect, it } from 'vitest';
import {
  celsiusToFahrenheit,
  cleanTemperature,
  cleanWeight,
  kgToPounds,
  mergeItems,
  newestProgram,
  parseTriageProgram,
  poundsToKg,
  symptomStory,
  triage,
  weightChange,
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
  it('accepts the shipped program', () => expect(shipped?.revision).toBe(2));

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

  it('rejects a program whose self-care tips are malformed', () => {
    expect(parseTriageProgram({ ...shipped, tips: 'rest' })).toBeNull();
    expect(
      parseTriageProgram({
        ...shipped,
        tips: [{ ...shipped.tips?.[0], when: { op: 'modelSays' } }],
      }),
    ).toBeNull();
    expect(
      parseTriageProgram({ ...shipped, tips: [{ ...shipped.tips?.[0], cites: [] }] }),
    ).toBeNull();
    const withoutTips = { ...shipped, tips: undefined };
    expect(parseTriageProgram(withoutTips)).not.toBeNull();
  });

  it('only takes a newer, valid revision from the bundle', () => {
    const next = shipped.revision + 1;
    expect(newestProgram(shipped, { ...shipped, revision: next }).revision).toBe(next);
    expect(newestProgram(shipped, { ...shipped, revision: shipped.revision })).toBe(shipped);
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

  it('keeps only plausible weights, to one decimal, and converts pounds', () => {
    expect(cleanWeight(61.26)).toBe(61.3);
    expect(cleanWeight(5)).toBeNull();
    expect(cleanWeight(Number.NaN)).toBeNull();
    expect(poundsToKg(150)).toBe(68);
    expect(kgToPounds(68)).toBe(149.9);
  });

  it('measures weight lost between the first and latest weights of the last 30 days', () => {
    const checkins = [
      day('2026-10-01', { weightKg: 80 }),
      day('2026-10-30', { weightKg: 64 }),
      day('2026-11-01', { weightKg: 64 }),
      day('2026-11-10'),
      day('2026-11-20', { weightKg: 60.8 }),
    ];
    expect(weightChange(checkins, '2026-11-21')).toEqual({
      fromKg: 64,
      fromDate: '2026-10-30',
      toKg: 60.8,
      toDate: '2026-11-20',
      lossPercent: 5,
    });
    expect(weightChange([day('2026-11-20', { weightKg: 60 })], '2026-11-21')).toBeNull();
  });

  it('shows the self-care tips that hold today, without changing the level', () => {
    const chills = triage(
      shipped,
      [day('2026-11-21', { ratings: { chills: { frequency: 1 } } })],
      '2026-11-21',
    );
    expect(chills.level).toBe('AMBER');
    expect(chills.tips.map((t) => t.id)).toEqual(['take-temperature', 'keep-numbers']);
    expect(chills.tips[0]?.cites[0]?.source).toBe('cdc-fever');
    const fatigue = triage(
      shipped,
      [day('2026-11-21', { ratings: { fatigue: { severity: 1 } } })],
      '2026-11-21',
    );
    expect([fatigue.level, fatigue.tips]).toEqual(['GREEN', []]);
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
      tips: [],
      revision: 2,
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
