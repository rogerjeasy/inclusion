import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assembleTriageProgram,
  runTriageGates,
  triageCompilePrompt,
  type TriageCompileBase,
  type TriageProgram1,
} from '../src/triage.ts';

const shipped = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '../../conformance/records/triage-program-1.json',
    ),
    'utf8',
  ),
) as TriageProgram1;

const clone = (): TriageProgram1 => structuredClone(shipped);
const codes = (p: unknown) => runTriageGates(p).failures.map((f) => `${f.gate}:${f.code}`);

describe('triage gates', () => {
  it('pass the hand-curated program that ships in the bundle', () => {
    expect(runTriageGates(shipped)).toEqual({ pass: true, failures: [] });
  });

  it('T1: rejects a program that does not match the schema', () => {
    expect(codes({ ...clone(), extra: true })[0]).toBe('T1:SCHEMA');
    const p = clone();
    (p.rules[0] as { message: string }).message = 'youAreFine';
    expect(codes(p)[0]).toBe('T1:SCHEMA');
  });

  it('T2: rejects a cite to a source the program does not list', () => {
    const p = clone();
    p.rules[0]!.cites[0]!.source = 'blog';
    expect(codes(p)).toContain('T2:UNKNOWN_SOURCE');
  });

  it('T3: rejects a span that is not verbatim in its source', () => {
    const p = clone();
    p.rules[1]!.cites[0]!.span = 'Chills are usually nothing to worry about.';
    expect(runTriageGates(p).failures).toContainEqual({
      gate: 'T3',
      code: 'SPAN_NOT_VERBATIM',
      detail: 'chills',
    });
  });

  it('T3: spans match across line breaks and repeated spaces', () => {
    const p = clone();
    p.rules[1]!.cites[0]!.span = 'Chills   and\nsweats.';
    expect(runTriageGates(p).pass).toBe(true);
  });

  it('T4: rejects duplicate rules and attributes a symptom is not rated on', () => {
    const p = clone();
    p.rules.push({ ...p.rules[0]! });
    p.rules.push({
      ...p.rules[8]!,
      id: 'diarrhea-severity',
      when: { op: 'scoreAtLeast', symptom: 'diarrhea', attribute: 'severity', value: 2 },
    });
    expect(codes(p)).toEqual(expect.arrayContaining(['T4:DUPLICATE_RULE', 'T4:UNRATED_ATTRIBUTE']));
  });

  it('T5: a compiled program can never drop or loosen the fever rule', () => {
    const dropped = clone();
    dropped.rules = dropped.rules.filter((r) => r.id !== 'fever') as TriageProgram1['rules'];
    expect(codes(dropped)).toContain('T5:FEVER_RULE_MISSING');
    const loosened = clone();
    loosened.rules[0]!.when = { op: 'temperatureAtLeast', celsius: 38.5 };
    expect(codes(loosened)).toContain('T5:FEVER_RULE_MISSING');
  });
});

describe('triage compile contract', () => {
  const base: TriageCompileBase = {
    revision: 2,
    compilerVersion: 'triage-compiler-1',
    compiledAt: '2026-11-22',
    scale: shipped.scale,
    symptoms: shipped.symptoms,
    sources: shipped.sources,
  };

  it('puts only public guidance in the prompt', () => {
    const prompt = triageCompilePrompt(base);
    expect(prompt).toContain('SOURCE cdc-fever');
    expect(prompt).toContain('100.4ºF (38ºC)');
  });

  it('assembles the model rules onto the fixed base, then the gates decide', () => {
    const reply = '```json\n' + JSON.stringify({ rules: shipped.rules }) + '\n```';
    const p = assembleTriageProgram(reply, base) as TriageProgram1;
    expect(p.revision).toBe(2);
    expect(runTriageGates(p).pass).toBe(true);
  });

  it('returns null for a reply that is not a rules object', () => {
    expect(assembleTriageProgram('not json', base)).toBeNull();
    expect(assembleTriageProgram('{"rule":[]}', base)).toBeNull();
  });
});
