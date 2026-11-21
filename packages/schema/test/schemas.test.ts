import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { factsSchema } from '../src/index.ts';
import {
  validateCriteriaProgram,
  validateFacts,
  validatePredicate,
  validateTriageProgram,
} from '../src/validate.ts';

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'conformance',
  'fixtures',
);
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

describe('facts-onc-1', () => {
  const props = Object.entries(factsSchema.properties);

  it('numbers every fact uniquely and contiguously from 1', () => {
    const ns = props.map(([, p]) => p['x-fact'].n).sort((a, b) => a - b);
    expect(ns).toEqual(ns.map((_, i) => i + 1));
  });

  it('covers both version-1 cancers with about 40 facts (REC-06)', () => {
    expect(props.length).toBeGreaterThanOrEqual(40);
    expect(factsSchema.properties.primary_cancer.properties.value.enum).toEqual([
      'BREAST',
      'NSCLC',
    ]);
  });

  it('gives every date fact a de-identified months name', () => {
    for (const [id, p] of props) {
      const v = p.properties.value as { format?: string };
      if (v.format === 'date')
        expect((p['x-fact'] as { deidName?: string }).deidName, id).toMatch(/^months_since_/);
    }
  });

  it('only lets set members imply members of the same set', () => {
    const p = factsSchema.properties.prior_therapy_classes;
    const domain: readonly string[] = p.properties.value.items.enum;
    for (const [m, implied] of Object.entries(p['x-fact'].implies)) {
      expect(domain).toContain(m);
      for (const i of implied) expect(domain).toContain(i);
    }
  });

  it('accepts a well-formed facts document and rejects unknown IDs, bad values and extra fields', () => {
    expect(
      validateFacts({ age_years: { value: 54 }, conditions: { value: [], complete: true } }).ok,
    ).toBe(true);
    expect(validateFacts({ shoe_size: { value: 9 } }).ok).toBe(false);
    expect(validateFacts({ age_years: { value: 'fifty' } }).ok).toBe(false);
    expect(validateFacts({ her2_status: { value: 'UNKNOWN' } }).ok).toBe(false);
    expect(validateFacts({ age_years: { value: 54, note: 'free text' } }).ok).toBe(false);
    expect(validateFacts({ her2_status: { value: 'LOW', qualifier: 'see report' } }).ok).toBe(
      false,
    );
  });
});

describe('predicates-1', () => {
  it('accepts every operator', () => {
    for (const p of [
      { op: 'eq', fact: 'sex_at_birth', value: 'FEMALE' },
      { op: 'in', fact: 'stage', value: ['IV'] },
      { op: 'notIn', fact: 'stage', value: ['I'] },
      { op: 'gte', fact: 'age_years', value: 18 },
      { op: 'lte', fact: 'ecog', value: 1 },
      { op: 'between', fact: 'age_years', value: { min: 18, max: 75 } },
      { op: 'exists', fact: 'conditions', value: ['HIV'] },
      { op: 'absent', fact: 'conditions', value: ['HIV'] },
      { op: 'elapsedAtLeast', fact: 'last_chemotherapy_date', value: { days: 28 } },
      { op: 'elapsedAtMost', fact: 'diagnosis_date', value: { months: 12 } },
      { op: 'withinMonths', fact: 'diagnosis_date', value: 6 },
      { op: 'any', args: [{ op: 'gte', fact: 'age_years', value: 18 }] },
    ]) {
      expect(validatePredicate(p).errors, JSON.stringify(p)).toEqual([]);
    }
  });

  it('rejects unknown operators, empty composites, ambiguous windows and extra fields in children', () => {
    expect(validatePredicate({ op: 'not', args: [] }).ok).toBe(false);
    expect(validatePredicate({ op: 'all', args: [] }).ok).toBe(false);
    expect(
      validatePredicate({
        op: 'elapsedAtLeast',
        fact: 'diagnosis_date',
        value: { days: 1, months: 1 },
      }).ok,
    ).toBe(false);
    expect(
      validatePredicate({
        op: 'all',
        args: [{ op: 'gte', fact: 'age_years', value: 18, note: 'x' }],
      }).ok,
    ).toBe(false);
  });
});

describe('conformance fixtures', () => {
  const trials = readdirSync(fixtures).filter((f) => f.endsWith('.json'));
  const personas = readdirSync(join(fixtures, 'personas')).filter((f) => f.endsWith('.json'));

  it.each(trials)('%s is a valid criteria-program-1 document', (file) => {
    expect(validateCriteriaProgram(json(join(fixtures, file))).errors).toEqual([]);
  });

  it.each(personas)('persona %s is a valid facts-onc-1 document', (file) => {
    const p = json(join(fixtures, 'personas', file)) as { facts: unknown };
    expect(validateFacts(p.facts).errors).toEqual([]);
  });

  it('rejects a sponsor field (invariant I8) and a rescreened key criterion', () => {
    const trial = json(join(fixtures, 'NCT99000001.json')) as Record<string, unknown> & {
      hard: object[];
    };
    expect(validateCriteriaProgram({ ...trial, sponsor: 'Acme' }).ok).toBe(false);
    const bad = {
      ...trial,
      hard: [
        {
          id: 'h99',
          kind: 'INCLUSION',
          key: true,
          rescreened: true,
          span: 'x',
          op: 'gte',
          fact: 'anc',
          value: 1,
        },
      ],
    };
    expect(validateCriteriaProgram(bad).ok).toBe(false);
  });
});

describe('triage-program-1', () => {
  const program = json(join(fixtures, '..', 'records', 'triage-program-1.json')) as {
    rules: { when: unknown }[];
  };

  it('accepts the shipped Daily Pulse program', () => {
    expect(validateTriageProgram(program).errors).toEqual([]);
  });

  it('rejects unknown operators, symptoms and out-of-range scores', () => {
    const withRule = (when: unknown) => ({ ...program, rules: [{ ...program.rules[0], when }] });
    expect(validateTriageProgram(withRule({ op: 'modelSays', value: 'RED' })).ok).toBe(false);
    expect(
      validateTriageProgram(
        withRule({ op: 'scoreAtLeast', symptom: 'hiccups', attribute: 'severity', value: 2 }),
      ).ok,
    ).toBe(false);
    expect(
      validateTriageProgram(
        withRule({ op: 'scoreAtLeast', symptom: 'pain', attribute: 'severity', value: 5 }),
      ).ok,
    ).toBe(false);
  });

  it('only accepts public-domain US-government sources', () => {
    const p = structuredClone(program) as unknown as { sources: { url: string }[] };
    p.sources[0]!.url = 'https://example.com/fever';
    expect(validateTriageProgram(p).ok).toBe(false);
  });
});
