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

  it('ships self-care tips that cite their sources', () => {
    expect(shipped.tips?.map((t) => t.id)).toEqual(['take-temperature', 'keep-numbers']);
  });

  it('T1: a tip must use a known tip message', () => {
    const p = clone();
    (p.tips![0] as { message: string }).message = 'restAndYoullBeFine';
    expect(codes(p)[0]).toBe('T1:SCHEMA');
  });

  it('T2/T3: a tip span must be verbatim in a listed source', () => {
    const unknown = clone();
    unknown.tips![0]!.cites[0]!.source = 'blog';
    expect(runTriageGates(unknown).failures).toContainEqual({
      gate: 'T2',
      code: 'UNKNOWN_SOURCE',
      detail: 'take-temperature',
    });
    const invented = clone();
    invented.tips![1]!.cites[0]!.span = 'A fever usually goes away on its own.';
    expect(runTriageGates(invented).failures).toContainEqual({
      gate: 'T3',
      code: 'SPAN_NOT_VERBATIM',
      detail: 'keep-numbers',
    });
  });

  it('T4: rejects duplicate tips and attributes a symptom is not rated on', () => {
    const p = clone();
    p.tips!.push({ ...p.tips![0]! });
    p.tips!.push({
      ...p.tips![1]!,
      id: 'constipation-often',
      when: { op: 'scoreAtLeast', symptom: 'constipation', attribute: 'frequency', value: 1 },
    });
    expect(codes(p)).toEqual(expect.arrayContaining(['T4:DUPLICATE_TIP', 'T4:UNRATED_ATTRIBUTE']));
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
    ...(shipped.tips && { tips: shipped.tips }),
  };

  it('puts only public guidance in the prompt', () => {
    const prompt = triageCompilePrompt(base);
    expect(prompt).toContain('SOURCE cdc-fever');
    expect(prompt).toContain('100.4ºF (38ºC)');
    expect(prompt).toContain('self-care tips');
  });

  it('assembles the model rules onto the fixed base, then the gates decide', () => {
    const reply = '```json\n' + JSON.stringify({ rules: shipped.rules }) + '\n```';
    const p = assembleTriageProgram(reply, base) as TriageProgram1;
    expect(p.revision).toBe(2);
    expect(runTriageGates(p).pass).toBe(true);
  });

  it('keeps the shipped tips when the reply proposes none, and takes proposed ones', () => {
    const kept = assembleTriageProgram(JSON.stringify({ rules: shipped.rules }), base);
    expect((kept as TriageProgram1).tips).toEqual(shipped.tips);
    const one = shipped.tips!.slice(0, 1);
    const proposed = assembleTriageProgram(
      JSON.stringify({ rules: shipped.rules, tips: one }),
      base,
    );
    expect((proposed as TriageProgram1).tips).toEqual(one);
    expect(runTriageGates(proposed).pass).toBe(true);
  });

  it('returns null for a reply that is not a rules object', () => {
    expect(assembleTriageProgram('not json', base)).toBeNull();
    expect(assembleTriageProgram('{"rule":[]}', base)).toBeNull();
  });
});
