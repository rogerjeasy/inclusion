import { describe, expect, it } from 'vitest';
import {
  estimatePressure,
  factCategory,
  isPressureCategory,
  PRESSURE_CATEGORIES,
  PRESSURE_MIN_REPORTS,
  randomize,
  topBlocker,
  truthProbability,
} from '../src/pressure';

/** A seeded generator (mulberry32), so the simulation is reproducible. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('topBlocker', () => {
  it('picks the category that blocked the most trials, one count per trial', () => {
    expect(
      topBlocker([
        ['prior_lines_metastatic', 'prior_therapy_classes'],
        ['prior_therapy_classes'],
        ['ecog'],
      ]),
    ).toBe('PRIOR_TREATMENT');
  });

  it('breaks ties by the fixed list order, and returns null without a known category', () => {
    expect(topBlocker([['ecog'], ['brain_mets_status']])).toBe('BRAIN_METASTASES');
    expect(topBlocker([['unknown_fact'], []])).toBeNull();
    expect(topBlocker([])).toBeNull();
  });

  it('maps every fact it knows to a listed category', () => {
    expect(factCategory('her2_status')).toBe('BIOMARKER');
    expect(factCategory('nope')).toBeNull();
    for (const c of PRESSURE_CATEGORIES) expect(isPressureCategory(c)).toBe(true);
    expect(isPressureCategory('EVIL')).toBe(false);
  });
});

describe('randomize', () => {
  it('keeps the truth with probability p, and otherwise reports another category', () => {
    expect(randomize('BIOMARKER', () => 0)).toBe('BIOMARKER');
    const other = randomize(
      'BIOMARKER',
      (() => {
        const xs = [0.99, 0];
        return () => xs.shift() ?? 0;
      })(),
    );
    expect(other).not.toBe('BIOMARKER');
    expect(truthProbability()).toBeCloseTo(4 / 13, 6);
  });
});

describe('estimatePressure', () => {
  it('shows nothing below the minimum number of reports', () => {
    const m = estimatePressure({ BIOMARKER: PRESSURE_MIN_REPORTS - 1 });
    expect(m).toEqual({
      reports: PRESSURE_MIN_REPORTS - 1,
      enough: false,
      categories: [],
      suppressed: 0,
    });
  });

  it('recovers the true distribution from randomized reports', () => {
    const rand = seeded(42);
    const truth: Record<string, number> = {
      PRIOR_TREATMENT: 6000,
      BRAIN_METASTASES: 3000,
      BIOMARKER: 1000,
    };
    const counts: Record<string, number> = {};
    for (const [cat, n] of Object.entries(truth)) {
      for (let i = 0; i < n; i++) {
        const r = randomize(cat as (typeof PRESSURE_CATEGORIES)[number], rand);
        counts[r] = (counts[r] ?? 0) + 1;
      }
    }
    const m = estimatePressure(counts);
    expect(m.enough).toBe(true);
    expect(m.reports).toBe(10_000);
    const byCat = Object.fromEntries(m.categories.map((c) => [c.category, c.estimate]));
    expect(m.categories[0]?.category).toBe('PRIOR_TREATMENT');
    expect(byCat.PRIOR_TREATMENT).toBeGreaterThan(5500);
    expect(byCat.PRIOR_TREATMENT).toBeLessThan(6500);
    expect(byCat.BRAIN_METASTASES).toBeGreaterThan(2500);
    expect(byCat.BRAIN_METASTASES).toBeLessThan(3500);
  });

  it('suppresses categories with small estimates and ignores junk counts', () => {
    const counts: Record<string, number> = { EVIL: 1e9 };
    for (const c of PRESSURE_CATEGORIES) counts[c] = 100;
    counts.BIOMARKER = 400;
    const m = estimatePressure(counts);
    expect(m.reports).toBe(1300);
    expect(m.categories.map((c) => c.category)).toEqual(['BIOMARKER']);
    expect(m.suppressed).toBe(9);
  });
});
