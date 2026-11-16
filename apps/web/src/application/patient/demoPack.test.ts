import { listFixtures, loadFixture, loadPersona } from '@inclusion/conformance';
import type { CriteriaProgram, DeidentifiedSummary, Facts, JudgeBatch } from '../../domain';
import { factsSignature, packVerdicts, parseDemoPack, type DemoPack } from './demoPack';
import type { JudgePort, JudgeResult } from './ports';
import { runScreening } from './screening';

const programs = listFixtures()
  .filter((f) => /^NCT\d+\.json$/.test(f))
  .map((f) => loadFixture(f) as CriteriaProgram);
const facts = loadPersona('rosa').facts as unknown as Facts;
const NOW = new Date('2026-11-16T10:00:00Z');

/** A judge that answers every question, citing its facts; counts its calls. */
function recordingJudge(): JudgePort & { calls: number } {
  const j = {
    calls: 0,
    judge: async (summary: DeidentifiedSummary, batch: JudgeBatch): Promise<JudgeResult> => {
      j.calls++;
      const labelOf = new Map(
        summary.lines.filter((l) => !l.unknown).map((l) => [l.factId, l.label]),
      );
      const items = batch.questions.map((q) => {
        const cite = q.facts.map((f) => labelOf.get(f)).filter(Boolean);
        return {
          id: q.label,
          verdict: cite.length > 0 ? 'DOES_NOT_APPLY' : 'UNKNOWN',
          facts: cite,
        };
      });
      return { reply: { kind: 'TEXT', text: JSON.stringify(items) }, source: 'IN_CLOUD' };
    },
  };
  return j;
}

const pack = (over: Partial<DemoPack> = {}): DemoPack => ({
  v: 1,
  bundleVersion: 4,
  builtAt: '2026-11-15T08:00:00Z',
  model: 'gemini-3.5-flash-lite',
  samples: { rosa: { signature: factsSignature(facts), verdicts: { q1: 'DOES_NOT_APPLY' } } },
  ...over,
});

describe('demo pack', () => {
  it('parses a pack and drops anything that is not a verdict', () => {
    const p = parseDemoPack({
      v: 1,
      bundleVersion: 4,
      builtAt: '2026-11-15T08:00:00Z',
      samples: { rosa: { signature: 's', verdicts: { a: 'APPLIES', b: 'MAYBE', c: 3 } }, bad: 1 },
    });
    expect(p?.samples).toEqual({ rosa: { signature: 's', verdicts: { a: 'APPLIES' } } });
    expect(parseDemoPack({ v: 2 })).toBeNull();
    expect(parseDemoPack('nope')).toBeNull();
  });

  it('signs facts independently of key order, and any edit changes the signature', () => {
    const reversed = Object.fromEntries(Object.entries(facts).reverse()) as Facts;
    expect(factsSignature(reversed)).toBe(factsSignature(facts));
    const edited = { ...facts, ecog: { value: 2 } } as Facts;
    expect(factsSignature(edited)).not.toBe(factsSignature(facts));
  });

  it('applies only to the same sample, bundle, facts and a recent build', () => {
    expect(packVerdicts(pack(), 'rosa', facts, 4, NOW)).toEqual({ q1: 'DOES_NOT_APPLY' });
    expect(packVerdicts(pack(), 'mei', facts, 4, NOW)).toBeNull();
    expect(packVerdicts(pack(), 'rosa', facts, 5, NOW)).toBeNull();
    expect(
      packVerdicts(pack(), 'rosa', { ...facts, ecog: { value: 2 } } as Facts, 4, NOW),
    ).toBeNull();
    expect(
      packVerdicts(pack({ builtAt: '2026-10-01T00:00:00Z' }), 'rosa', facts, 4, NOW),
    ).toBeNull();
    expect(packVerdicts(null, 'rosa', facts, 4, NOW)).toBeNull();
    expect(packVerdicts(pack(), undefined, facts, 4, NOW)).toBeNull();
  });

  it('a demo seeded with the pack screens with zero model calls and the same results', async () => {
    const base = {
      facts,
      programs,
      profile: null,
      now: '2026-11-15',
      mode: 'DEVICE_ONLY' as const,
    };
    // What the server does once per bundle (build-demo-pack.ts): screen with a real judge.
    const server = recordingJudge();
    const built = await runScreening({ ...base, verdicts: {}, judge: server });
    expect(server.calls).toBeGreaterThan(0);
    // What every demo does: start from the pack's answers.
    const demo = recordingJudge();
    const out = await runScreening({ ...base, verdicts: built.verdicts, judge: demo });
    expect(demo.calls).toBe(0);
    expect(out.results).toEqual(built.results);
  });
});

describe('packAvailable', () => {
  it('tells a missing or outdated pack from facts that were edited', async () => {
    const { packAvailable, parseDemoPack: parse } = await import('./demoPack');
    const p = parse({ v: 1, bundleVersion: 4, builtAt: '2026-11-10T00:00:00Z', samples: {} });
    const now = new Date('2026-11-15T00:00:00Z');
    expect(packAvailable(p, 4, now)).toBe(true);
    expect(packAvailable(p, 5, now)).toBe(false);
    expect(packAvailable(null, 4, now)).toBe(false);
    expect(packAvailable(p, 4, new Date('2026-12-15T00:00:00Z'))).toBe(false);
    // A pack that answered nothing for this sample is not ready for it.
    expect(packAvailable(p, 4, now, 'rosa')).toBe(false);
    const full = parse({
      v: 1,
      bundleVersion: 4,
      builtAt: '2026-11-10T00:00:00Z',
      samples: { rosa: { signature: 's', verdicts: { q: 'APPLIES' } } },
    });
    expect(packAvailable(full, 4, now, 'rosa')).toBe(true);
  });
});
