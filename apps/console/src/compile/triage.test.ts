// The triage compile path with a scripted compiler: no model is ever called in tests.
import { describe, expect, it, vi } from 'vitest';
import type { TriageProgram1 } from '@inclusion/trials/triage';
import { compileTriage, type TriageCandidate, type TriageStorePort } from './triage';
import { ModelError, type ModelPort } from './worker';
import shippedJson from '../../../../packages/conformance/records/triage-program-1.json';

const shipped = shippedJson as unknown as TriageProgram1;

const base = {
  compiledAt: '2026-11-22',
  scale: shipped.scale,
  symptoms: shipped.symptoms,
  sources: shipped.sources,
};

function store(published: number | null = null) {
  const written: TriageCandidate[] = [];
  const port: TriageStorePort = {
    publishedRevision: vi.fn(async () => published),
    write: vi.fn(async (c: TriageCandidate) => void written.push(c)),
  };
  return { port, written };
}

const scripted = (reply: string | Error): ModelPort & { prompts: string[] } => {
  const prompts: string[] = [];
  return {
    prompts,
    compile: async (prompt) => {
      prompts.push(prompt);
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
};

describe('compileTriage (ONLY_IN_CLOUD, scripted)', () => {
  it('writes a candidate one revision above the published program when every gate passes', async () => {
    const s = store(1);
    const model = scripted(JSON.stringify({ rules: shipped.rules }));
    const out = await compileTriage({ model, store: s.port }, base, 'gemini-test', 1);
    expect(out).toEqual({ kind: 'WRITTEN', revision: 2, rules: shipped.rules.length });
    expect(s.written[0]?.program.revision).toBe(2);
    expect(s.written[0]?.program.compilerVersion).toBe('triage-compiler-1');
    // Only public guidance went to the model.
    expect(model.prompts[0]).toContain('SOURCE cdc-fever');
  });

  it('never writes a program whose spans are not verbatim', async () => {
    const s = store();
    const rules = structuredClone(shipped.rules);
    rules[0]!.cites[0]!.span = 'Fevers are common and usually harmless.';
    const out = await compileTriage(
      { model: scripted(JSON.stringify({ rules })), store: s.port },
      base,
      'gemini-test',
      1,
    );
    expect(out).toMatchObject({ kind: 'REJECTED' });
    expect(out.kind === 'REJECTED' && out.failures[0]).toEqual({
      gate: 'T3',
      code: 'SPAN_NOT_VERBATIM',
      detail: 'fever',
    });
    expect(s.written).toEqual([]);
  });

  it('degrades gracefully when the cloud model is capped: nothing is written', async () => {
    const s = store();
    const out = await compileTriage(
      { model: scripted(new ModelError('QUOTA')), store: s.port },
      base,
      'gemini-test',
      1,
    );
    expect(out).toEqual({ kind: 'FAILED', code: 'QUOTA' });
    expect(s.written).toEqual([]);
  });

  it('reports a reply that is not a rules object', async () => {
    const out = await compileTriage(
      { model: scripted('Sure! Here are some rules.'), store: store().port },
      base,
      'gemini-test',
      1,
    );
    expect(out).toEqual({ kind: 'FAILED', code: 'MALFORMED' });
  });
});
