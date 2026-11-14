import { loadFixture, loadPersona } from '@inclusion/conformance';
import { haversineKm } from './geo';
import { phaseRank } from './rank';
import { EngineInputError, screen } from './screen';
import { applyPlan, doorCheck, eligibilityCalendar, oneFactAway } from './simulators';
import type { CriteriaProgram, Facts, ScreenInput } from './types';

const trial = (n: string): CriteriaProgram => loadFixture(`${n}.json`) as CriteriaProgram;
const mei = loadPersona('mei').facts as unknown as Facts;
const COLUMBUS = { lat: 39.96, lon: -83.0, radiusKm: 160 };

describe('screen', () => {
  it('rejects a malformed date or location instead of guessing', () => {
    const input: ScreenInput = {
      facts: {},
      trials: [],
      profile: null,
      verdicts: {},
      now: '2026-11-20',
    };
    expect(() => screen({ ...input, now: '20/11/2026' })).toThrow(EngineInputError);
    expect(() => screen({ ...input, profile: { lat: 91, lon: 0, radiusKm: 10 } })).toThrow(
      EngineInputError,
    );
    expect(() => screen({ ...input, profile: { lat: 0, lon: 0, radiusKm: Number.NaN } })).toThrow(
      EngineInputError,
    );
  });

  it('keeps the first copy of a duplicated trial', () => {
    const t = trial('NCT99000004');
    const r = screen({
      facts: mei,
      trials: [t, { ...t, hard: [] }],
      profile: COLUMBUS,
      verdicts: {},
      now: '2026-11-20',
    });
    expect(r.trials).toHaveLength(1);
    expect(r.trials[0]?.criteria).toHaveLength(t.hard.length);
  });

  it('treats a re-measured criterion as non-key even if the program says key', () => {
    const t = trial('NCT99000001');
    const hard = t.hard.map((c) => (c.id === 'h7' ? { ...c, key: true } : c));
    const r = screen({
      facts: {},
      trials: [{ ...t, hard }],
      profile: null,
      verdicts: {},
      now: '2026-11-20',
    });
    expect(r.trials[0]?.openOther).toContain('h7');
    expect(r.trials[0]?.openKey).not.toContain('h7');
  });

  it('is pure: the same input gives the same output and the input is not mutated', () => {
    const input: ScreenInput = {
      facts: mei,
      trials: [trial('NCT99000004'), trial('NCT99000001')],
      profile: COLUMBUS,
      verdicts: {},
      now: '2026-11-20',
    };
    const snapshot = JSON.stringify(input);
    expect(screen(input)).toEqual(screen(input));
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it('measures distance with haversine to 0.01 km', () => {
    expect(haversineKm(39.96, -83.0, 39.96, -83.0)).toBe(0);
    expect(haversineKm(39.96, -83.0, 39.7589, -84.1916)).toBe(104.14);
    expect(haversineKm(0, 0, 0, 180)).toBe(20015.11);
  });

  it('orders phases 3, 2, 1/2, 1, then the rest', () => {
    expect(
      [
        ['PHASE3'],
        ['PHASE2', 'PHASE3'],
        ['PHASE2'],
        ['PHASE1', 'PHASE2'],
        ['PHASE1'],
        ['EARLY_PHASE1'],
        ['PHASE4'],
        ['NA'],
      ].map((p) => phaseRank(p as never)),
    ).toEqual([0, 0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('simulators', () => {
  it('Door Check rejects a therapy class outside facts-onc-1', () => {
    expect(() =>
      applyPlan({}, { therapyClass: 'HOMEOPATHY', newMetastaticLine: false }, '2026-11-20'),
    ).toThrow(EngineInputError);
  });

  it('Door Check reports a door that a treatment would open, with the criterion responsible', () => {
    const noAntiHer2: Facts = {
      ...mei,
      prior_therapy_classes: { value: ['TAXANE'], complete: true },
    };
    const input: ScreenInput = {
      facts: noAntiHer2,
      trials: [trial('NCT99000004')],
      profile: COLUMBUS,
      verdicts: {},
      now: '2026-11-20',
    };
    expect(screen(input).trials[0]?.group).toBe('NOT_A_MATCH');
    const d = doorCheck(input, { therapyClass: 'ANTI_HER2_ANTIBODY', newMetastaticLine: false });
    expect(d.opens).toEqual([
      { nctId: 'NCT99000004', from: 'NOT_A_MATCH', to: 'POSSIBLE_MATCH', criteria: ['h3'] },
    ]);
    expect(d.closes).toEqual([]);
  });

  it('Door Check counts a new line and resets the chemotherapy date only for chemotherapy', () => {
    const { facts } = applyPlan(
      mei,
      { therapyClass: 'ADC_TOPO1', newMetastaticLine: true },
      '2026-11-20',
    );
    expect(facts.prior_lines_metastatic?.value).toBe(2);
    expect(facts.last_systemic_therapy_date?.value).toBe('2026-11-20');
    expect(facts.last_chemotherapy_date?.value).toBe('2026-04-10');
    const chemo = applyPlan(
      mei,
      { therapyClass: 'TAXANE', newMetastaticLine: true },
      '2026-11-20',
    ).facts;
    expect(chemo.last_chemotherapy_date?.value).toBe('2026-11-20');
  });

  it('the calendar never offers a date in the past and One Fact Away never names a known fact', () => {
    const input: ScreenInput = {
      facts: mei,
      trials: [trial('NCT99000001'), trial('NCT99000004')],
      profile: COLUMBUS,
      verdicts: {},
      now: '2026-11-20',
    };
    for (const e of eligibilityCalendar(input)) expect(e.date > input.now).toBe(true);
    for (const f of oneFactAway(input)) expect(Object.keys(mei)).not.toContain(f.fact);
  });
});
