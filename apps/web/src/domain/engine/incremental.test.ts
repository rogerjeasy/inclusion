// MAT-11: incremental re-screening must be indistinguishable from a full re-screen. Random edit
// sequences over the conformance fixtures (facts set and removed, verdicts given, programs
// replaced, location and date changed) are screened both ways and compared at every step.
import { listFixtures, loadFixture, loadPersona } from '@inclusion/conformance';
import { describe, expect, it } from 'vitest';
import { dependencyIndex, screenIncremental, type ScreenCache } from './incremental';
import { screen } from './screen';
import type { CriteriaProgram, Facts, LocationProfile, ScreenInput, Verdicts } from './types';

const PROGRAMS = listFixtures()
  .filter((f) => !f.includes('duplicate'))
  .map((f) => loadFixture(f) as CriteriaProgram);
const PERSONAS = ['rosa', 'daniel', 'mei'].map((p) => loadPersona(p).facts as unknown as Facts);

/** Every value any persona holds for each fact: the pool random edits draw from. */
const POOL = new Map<string, Facts[string][]>();
for (const p of PERSONAS)
  for (const [id, v] of Object.entries(p)) POOL.set(id, [...(POOL.get(id) ?? []), v]);
const FACT_IDS = [...POOL.keys()];
const QHASHES = PROGRAMS.flatMap((p) => p.soft.map((q) => q.qhash));
const PLACES: (LocationProfile | null)[] = [
  null,
  { lat: 42.34, lon: -71.1, radiusKm: 300 },
  { lat: 40.0, lon: -83.02, radiusKm: 5000 },
];

/** A small deterministic PRNG (mulberry32), so every failure is reproducible from its seed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;

/** A program with one rule's threshold or value nudged: a "changed" trial in a new list. */
function amend(p: CriteriaProgram, r: () => number): CriteriaProgram {
  const hard = p.hard.map((h, i) =>
    i === 0 && (h.op === 'gte' || h.op === 'lte')
      ? { ...h, value: h.value + (r() < 0.5 ? 1 : -1) }
      : h,
  );
  return { ...p, hard, sourceHash: `${p.sourceHash}-x` };
}

function step(input: ScreenInput, r: () => number): ScreenInput {
  const roll = r();
  if (roll < 0.45) {
    const id = pick(r, FACT_IDS);
    const facts: Record<string, Facts[string]> = { ...input.facts };
    if (r() < 0.3) delete facts[id];
    else facts[id] = pick(r, POOL.get(id) ?? []);
    return { ...input, facts };
  }
  if (roll < 0.65 && QHASHES.length > 0) {
    const verdicts: Record<string, Verdicts[string]> = { ...input.verdicts };
    verdicts[pick(r, QHASHES)] = pick(r, ['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN'] as const);
    return { ...input, verdicts };
  }
  if (roll < 0.8) {
    const i = Math.floor(r() * input.trials.length);
    const trials = input.trials.map((p, j) => (j === i ? amend(p, r) : p));
    return { ...input, trials };
  }
  if (roll < 0.88) {
    // A reloaded trial list: identical programs, new objects.
    return { ...input, trials: input.trials.map((p) => structuredClone(p)) };
  }
  if (roll < 0.94) return { ...input, profile: pick(r, PLACES) };
  return { ...input, now: pick(r, ['2026-11-15', '2026-12-20', '2027-03-01']) };
}

describe('incremental re-screening (MAT-11)', () => {
  it('gives exactly the results of a full screening, after any sequence of changes', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = rng(seed);
      let input: ScreenInput = {
        facts: pick(r, PERSONAS),
        trials: PROGRAMS,
        profile: pick(r, PLACES),
        verdicts: {},
        now: '2026-11-15',
        config: { shortlistSize: 5 },
      };
      let cache: ScreenCache | null = null;
      for (let i = 0; i < 30; i++) {
        const inc = screenIncremental(cache, input);
        expect(inc.results, `seed ${seed}, step ${i}`).toEqual(screen(input));
        cache = inc.cache;
        input = step(input, r);
      }
    }
  }, 60_000);

  it('re-checks only the trials that read a changed fact', () => {
    const facts = PERSONAS[0] as Facts;
    const base: ScreenInput = {
      facts,
      trials: PROGRAMS,
      profile: null,
      verdicts: {},
      now: '2026-11-15',
    };
    const first = screenIncremental(null, base);
    expect(first.full).toBe(true);
    expect(first.rescreened).toHaveLength(PROGRAMS.length);

    const id = 'ecog';
    const next = screenIncremental(first.cache, {
      ...base,
      facts: { ...facts, [id]: { value: 3 } },
    });
    const readers = PROGRAMS.filter((p) => dependencyIndex(p).has(id)).map((p) => p.nctId);
    expect(next.full).toBe(false);
    expect([...next.rescreened].sort()).toEqual(readers.sort());
    expect(readers.length).toBeLessThan(PROGRAMS.length);
  });

  it('re-checks nothing when nothing changed, and only the changed program in a new list', () => {
    const base: ScreenInput = {
      facts: PERSONAS[1] as Facts,
      trials: PROGRAMS,
      profile: null,
      verdicts: {},
      now: '2026-11-15',
    };
    const first = screenIncremental(null, base);
    expect(screenIncremental(first.cache, { ...base }).rescreened).toEqual([]);
    const reloaded = PROGRAMS.map((p) => structuredClone(p));
    const changed = { ...(reloaded[2] as CriteriaProgram), sourceHash: 'new' };
    reloaded[2] = changed;
    expect(screenIncremental(first.cache, { ...base, trials: reloaded }).rescreened).toEqual([
      changed.nctId,
    ]);
  });

  it('re-checks everything for a new date or a new location', () => {
    const base: ScreenInput = {
      facts: PERSONAS[2] as Facts,
      trials: PROGRAMS,
      profile: null,
      verdicts: {},
      now: '2026-11-15',
    };
    const first = screenIncremental(null, base);
    expect(screenIncremental(first.cache, { ...base, now: '2026-11-16' }).full).toBe(true);
    expect(
      screenIncremental(first.cache, { ...base, profile: { lat: 1, lon: 1, radiusKm: 10 } }).full,
    ).toBe(true);
  });

  it('indexes the facts each trial reads, plus the cancer type', () => {
    for (const p of PROGRAMS) {
      const deps = dependencyIndex(p);
      expect(deps.has('primary_cancer')).toBe(true);
      for (const q of p.soft) for (const f of q.facts) expect(deps.has(f)).toBe(true);
    }
  });
});
