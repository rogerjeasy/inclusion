import { loadFixture, loadPersona } from '@inclusion/conformance';
import { crossroads, simulatePath, stopMonths, travelTo, visitRate } from './crossroads';
import type { CriteriaProgram, Facts, ScreenInput } from './types';

const trials = ['401', '402', '403', '404', '405'].map(
  (n) => loadFixture(`NCT99000${n}.json`) as CriteriaProgram,
);
const facts = loadPersona('rosa').facts as unknown as Facts;
const input: ScreenInput = {
  facts,
  trials,
  profile: { lat: 39.96, lon: -83.0, radiusKm: 160 },
  verdicts: {},
  now: '2026-11-20',
};

describe('crossroads', () => {
  it('never changes the confirmed facts it is given', () => {
    const copy = JSON.parse(JSON.stringify(facts)) as Facts;
    crossroads(input, [{ id: 'A', kind: 'THERAPY', therapyClass: 'ADC_TOPO1' }], {
      stopAfterMonths: 6,
    });
    expect(facts).toEqual(copy);
  });

  it('one path closes every door while watching keeps them open', () => {
    const r = crossroads(
      input,
      [
        { id: 'A', kind: 'THERAPY', therapyClass: 'ADC_TOPO1' },
        { id: 'D', kind: 'WATCH' },
      ],
      { stopAfterMonths: 6 },
    );
    const [a, d] = r.paths;
    expect(a?.closed.map((c) => c.nctId)).toEqual(r.openNow.slice().sort());
    expect(d?.closed).toEqual([]);
    expect(d?.stillOpen).toHaveLength(r.openNow.length);
  });

  it('keeps the path’s own trial out of its door sets', () => {
    const b = simulatePath(
      input,
      { id: 'B', kind: 'TRIAL', nctId: 'NCT99000401' },
      {
        stopAfterMonths: 6,
      },
    );
    expect(b.openNow).not.toContain('NCT99000401');
    expect([...b.stillOpen, ...b.closed.map((c) => c.nctId)]).not.toContain('NCT99000401');
  });

  it('a therapy path without a class does not run', () => {
    const r = simulatePath(input, { id: 'A', kind: 'THERAPY' }, { stopAfterMonths: 6 });
    expect(r.status).toBe('UNKNOWN_CLASS');
  });

  it('clamps the stop horizon to whole months between 1 and 24', () => {
    expect(stopMonths(0)).toBe(1);
    expect(stopMonths(6.7)).toBe(6);
    expect(stopMonths(99)).toBe(24);
    expect(stopMonths(Number.NaN)).toBe(6);
  });

  it('reads visit frequency and travel from the listing and site coordinates', () => {
    const t401 = trials[0] as CriteriaProgram;
    expect(visitRate(t401)).toEqual({ num: 30, den: 21 });
    expect(
      visitRate({ ...t401, burden: [{ item: 'VISIT_FREQUENCY', value: 'MONTHLY', span: '' }] }),
    ).toEqual({ num: 1, den: 1 });
    expect(visitRate({ ...t401, burden: [] })).toBeNull();
    expect(travelTo(t401, { ...input, profile: null })).toBeNull();
    expect(travelTo(t401, input)).toEqual({
      km: 104.14,
      roundTripMinutes: 208,
      visitsPerMonthTenths: 14,
      monthlyMinutes: 297,
    });
  });
});
