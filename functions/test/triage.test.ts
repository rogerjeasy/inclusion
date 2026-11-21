import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decideTriage, readTriageCandidate } from '../src/triage/decide.js';

const program = JSON.parse(
  readFileSync(
    new URL('../../packages/conformance/records/triage-program-1.json', import.meta.url),
    'utf8',
  ),
) as { revision: number; rules: { id: string; cites: { span: string }[] }[] };

const candidate = (revision: number, p: unknown = { ...program, revision }) =>
  readTriageCandidate(`r${revision}`, {
    revision,
    compilerVersion: 'triage-compiler-1',
    program: p,
  });

describe('validateTriage decisions', () => {
  it('publishes a newer program that passes every gate', () => {
    const c = candidate(2);
    expect(c && decideTriage(c, 1)).toMatchObject({ kind: 'PUBLISH', program: { revision: 2 } });
    expect(c && decideTriage(c, null)).toMatchObject({ kind: 'PUBLISH' });
  });

  it('sends a program with an invented span to review, naming the rule', () => {
    const bad = structuredClone(program);
    bad.revision = 2;
    bad.rules[0]!.cites[0]!.span = 'A fever is usually nothing to worry about.';
    const c = candidate(2, bad);
    expect(c && decideTriage(c, 1)).toEqual({
      kind: 'REVIEW',
      failures: [{ gate: 'T3', code: 'SPAN_NOT_VERBATIM', detail: 'fever' }],
    });
  });

  it('sends a program without the fever rule to review', () => {
    const bad = { ...structuredClone(program), revision: 2 };
    bad.rules = bad.rules.filter((r) => r.id !== 'fever');
    const c = candidate(2, bad);
    const d = c && decideTriage(c, 1);
    expect(d?.kind).toBe('REVIEW');
    expect(d?.kind === 'REVIEW' && d.failures.map((f) => f.code)).toContain('FEVER_RULE_MISSING');
  });

  it('drops a revision that is not newer than the published one', () => {
    const c = candidate(1);
    expect(c && decideTriage(c, 1)).toEqual({ kind: 'STALE', published: 1 });
  });

  it('flags a candidate whose program revision does not match its own', () => {
    const c = candidate(3, { ...program, revision: 2 });
    expect(c && decideTriage(c, 1)).toEqual({
      kind: 'REVIEW',
      failures: [{ gate: 'T1', code: 'REVISION_MISMATCH' }],
    });
  });

  it('ignores documents that are not candidates', () => {
    expect(readTriageCandidate('x', undefined)).toBeUndefined();
    expect(readTriageCandidate('x', { revision: 'two', program: {} })).toBeUndefined();
  });
});
