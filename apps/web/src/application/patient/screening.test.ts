import { listFixtures, loadFixture, loadPersona } from '@inclusion/conformance';
import { describe, expect, it, vi } from 'vitest';
import type { CriteriaProgram, DeidentifiedSummary, Facts, JudgeBatch } from '../../domain';
import type { JudgePort, JudgeResult } from './ports';
import { runScreening } from './screening';

const programs = listFixtures()
  .filter((f) => /^NCT\d+\.json$/.test(f))
  .map((f) => loadFixture(f) as CriteriaProgram);
const facts = loadPersona('rosa').facts as unknown as Facts;
const base = { facts, programs, profile: null, verdicts: {}, now: '2026-11-15' } as const;

const answering = (
  verdict: 'APPLIES' | 'DOES_NOT_APPLY' | 'UNKNOWN',
  source: 'ON_DEVICE' | 'IN_CLOUD' = 'ON_DEVICE',
): JudgePort => ({
  judge: vi.fn(async (summary: DeidentifiedSummary, batch: JudgeBatch): Promise<JudgeResult> => {
    const labelOf = new Map(
      summary.lines.filter((l) => !l.unknown).map((l) => [l.factId, l.label]),
    );
    const items = batch.questions.map((q) => {
      const cite = q.facts.map((f) => labelOf.get(f)).filter(Boolean);
      return { id: q.label, verdict: cite.length > 0 ? verdict : 'UNKNOWN', facts: cite };
    });
    return { reply: { kind: 'TEXT', text: JSON.stringify(items) }, source };
  }),
});

describe('screening orchestrator', () => {
  it('falls back to rules only when no model can answer, and calls the judge once', async () => {
    const judge: JudgePort = {
      judge: vi.fn(
        async () => ({ reply: { kind: 'ERROR', error: 'SDK' }, source: null }) as JudgeResult,
      ),
    };
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(out.stats.rulesOnly).toBe(true);
    expect(judge.judge).toHaveBeenCalledTimes(1);
    expect(out.verdicts).toEqual({});
  });

  it('checkpoints verdicts after every batch and counts where questions ran', async () => {
    const checkpoints: number[] = [];
    const out = await runScreening({
      ...base,
      mode: 'CLOUD_BACKUP',
      judge: answering('APPLIES', 'IN_CLOUD'),
      onCheckpoint: (v) => void checkpoints.push(Object.keys(v).length),
    });
    expect(out.stats.questions).toBeGreaterThan(0);
    expect(out.stats.judgedInCloud).toBe(out.stats.questions);
    expect(checkpoints.length).toBeGreaterThan(0);
    expect(checkpoints).toEqual([...checkpoints].sort((a, b) => a - b));
  });

  it('never upgrades a malformed reply: it stays unknown and is retried next time', async () => {
    const judge: JudgePort = {
      judge: vi.fn(
        async () =>
          ({ reply: { kind: 'TEXT', text: 'not json' }, source: 'ON_DEVICE' }) as JudgeResult,
      ),
    };
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(Object.keys(out.verdicts)).toHaveLength(0);
    expect(out.stats.unknown).toBe(out.stats.questions);
  });

  it('stops between batches when aborted (the privacy dial was switched off)', async () => {
    const ctrl = new AbortController();
    const judge: JudgePort = {
      judge: vi.fn(async (s: DeidentifiedSummary, b: JudgeBatch) => {
        ctrl.abort();
        return answering('APPLIES').judge(s, b, 'DEVICE_ONLY');
      }),
    };
    await runScreening({ ...base, mode: 'CLOUD_BACKUP', judge, signal: ctrl.signal, batchSize: 1 });
    expect(judge.judge).toHaveBeenCalledTimes(1);
  });
});
