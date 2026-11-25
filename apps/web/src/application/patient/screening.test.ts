import { listFixtures, loadFixture, loadPersona } from '@inclusion/conformance';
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
    // Every question of a shortlisted trial is still open, though none reached a model.
    expect(out.stats.openQuestions).toBeGreaterThan(0);
    expect(out.stats.unknown).toBe(0);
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

describe('hybrid retry in the cloud', () => {
  /** The device returns garbage; the cloud (asked with { cloud: true }) answers properly. */
  const garbledDevice = (): JudgePort => {
    const cloud = answering('APPLIES', 'IN_CLOUD');
    return {
      judge: vi.fn(async (s: DeidentifiedSummary, b: JudgeBatch, mode, opts) =>
        opts?.cloud === true
          ? cloud.judge(s, b, mode)
          : ({ reply: { kind: 'TEXT', text: 'not json' }, source: 'ON_DEVICE' } as JudgeResult),
      ),
    };
  };

  it('asks the cloud again for what the device answered badly, when the backup is on', async () => {
    const judge = garbledDevice();
    const out = await runScreening({ ...base, mode: 'CLOUD_BACKUP', judge });
    expect(out.stats.retriedInCloud).toBe(out.stats.questions);
    expect(out.stats.judgedInCloud).toBe(out.stats.questions);
    const sources = new Set(Object.values(out.sources));
    expect(sources).toEqual(new Set(['IN_CLOUD']));
    expect(Object.keys(out.verdicts).length).toBeGreaterThan(0);
  });

  it('never retries in the cloud with Device only', async () => {
    const judge = garbledDevice();
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(out.stats.retriedInCloud).toBeUndefined();
    const calls = (judge.judge as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.every((c) => c[3] === undefined)).toBe(true);
  });

  it('labels each verdict with the device that answered it', async () => {
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge: answering('APPLIES') });
    expect(Object.keys(out.sources).length).toBeGreaterThan(0);
    expect(new Set(Object.values(out.sources))).toEqual(new Set(['ON_DEVICE']));
  });
});

describe('on-device audit', () => {
  const auditReply = (
    verdict: 'TRUE' | 'FALSE' | 'UNKNOWN',
    source: 'ON_DEVICE' | null = 'ON_DEVICE',
  ) =>
    vi.fn(async (): Promise<JudgeResult> => ({
      reply: { kind: 'TEXT', text: JSON.stringify({ value: 'x', check: 'x', verdict }) },
      source,
    }));

  it('keeps a device answer the audit confirms, asking one question at a time', async () => {
    const judge: JudgePort = { ...answering('APPLIES'), audit: auditReply('TRUE') };
    const plain = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge: answering('APPLIES') });
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(out.verdicts).toEqual(plain.verdicts);
    const definite = Object.values(plain.verdicts).filter((v) => v !== 'UNKNOWN').length;
    expect(definite).toBeGreaterThan(0);
    expect(judge.audit).toHaveBeenCalledTimes(out.stats.audited ?? -1);
    expect(out.stats.auditDropped).toBe(0);
    for (const [, q] of (judge.audit as ReturnType<typeof vi.fn>).mock.calls)
      expect(typeof (q as { question: string }).question).toBe('string');
  });

  it('turns an answer the audit contradicts into Unknown', async () => {
    const judge: JudgePort = { ...answering('APPLIES'), audit: auditReply('FALSE') };
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(out.stats.audited).toBeGreaterThan(0);
    expect(out.stats.auditDropped).toBe(out.stats.audited);
    expect(Object.values(out.verdicts).every((v) => v === 'UNKNOWN')).toBe(true);
  });

  it('never caches an answer whose audit did not run on the device', async () => {
    const judge: JudgePort = { ...answering('APPLIES'), audit: auditReply('TRUE', null) };
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(out.stats.auditDropped).toBe(out.stats.audited);
    expect(Object.values(out.verdicts).some((v) => v === 'APPLIES')).toBe(false);
  });

  it('sends what the audit dropped to the cloud when the backup is on', async () => {
    const cloud = answering('APPLIES', 'IN_CLOUD');
    const device = answering('APPLIES');
    const judge: JudgePort = {
      judge: vi.fn(async (s: DeidentifiedSummary, b: JudgeBatch, mode, opts) =>
        opts?.cloud === true ? cloud.judge(s, b, mode) : device.judge(s, b, mode),
      ),
      audit: auditReply('FALSE'),
    };
    const out = await runScreening({ ...base, mode: 'CLOUD_BACKUP', judge });
    expect(out.stats.retriedInCloud).toBeGreaterThanOrEqual(out.stats.auditDropped ?? 0);
    expect(new Set(Object.values(out.sources))).toContain('IN_CLOUD');
  });

  it('does not audit cloud answers', async () => {
    const judge: JudgePort = { ...answering('APPLIES', 'IN_CLOUD'), audit: auditReply('FALSE') };
    const out = await runScreening({ ...base, mode: 'CLOUD_BACKUP', judge });
    expect(judge.audit).not.toHaveBeenCalled();
    expect(out.stats.audited).toBeUndefined();
  });
});

describe('the audit of a family device’s answers (Hearth)', () => {
  const auditText = (verdict: string) => JSON.stringify({ value: 'x', check: 'x', verdict });
  /** A family device answers every question; its own audit says `reading` (absent: no audit). */
  const family = (
    reading: ((qhash: string) => string | undefined) | null,
    localAudit = vi.fn(),
  ): JudgePort => ({
    judge: vi.fn(async (s: DeidentifiedSummary, b: JudgeBatch): Promise<JudgeResult> => {
      const r = await answering('APPLIES').judge(s, b, 'DEVICE_ONLY');
      const audits: Record<string, { kind: 'TEXT'; text: string }> = {};
      if (reading)
        for (const q of b.questions) {
          const t = reading(q.qhash);
          if (t !== undefined) audits[q.qhash] = { kind: 'TEXT', text: t };
        }
      return { ...r, rung: 'FAMILY_DEVICE', ...(reading && { audits }) };
    }),
    audit: localAudit,
  });

  it('keeps a family answer its host’s audit confirms, without asking this device', async () => {
    const judge = family(() => auditText('TRUE'));
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge });
    expect(out.stats.audited).toBeGreaterThan(0);
    expect(out.stats.auditDropped).toBe(0);
    expect(judge.audit).not.toHaveBeenCalled();
    expect(Object.values(out.verdicts)).toContain('APPLIES');
    expect(new Set(Object.values(out.sources))).toEqual(new Set(['FAMILY_DEVICE']));
  });

  it('turns a family answer its host’s audit contradicts into Unknown', async () => {
    const out = await runScreening({
      ...base,
      mode: 'DEVICE_ONLY',
      judge: family(() => auditText('FALSE')),
    });
    expect(out.stats.audited).toBeGreaterThan(0);
    expect(out.stats.auditDropped).toBe(out.stats.audited);
    expect(Object.values(out.verdicts)).not.toContain('APPLIES');
  });

  it('a definite family answer with no audit reading stays out of the cache (fails closed)', async () => {
    const out = await runScreening({
      ...base,
      mode: 'DEVICE_ONLY',
      judge: family(() => undefined),
    });
    expect(out.stats.auditDropped).toBe(out.stats.audited);
    expect(Object.values(out.verdicts)).not.toContain('APPLIES');
  });

  it('a host that ran no audit (older app, prepared demo answers) is taken as before', async () => {
    const out = await runScreening({ ...base, mode: 'DEVICE_ONLY', judge: family(null) });
    expect(out.stats.audited).toBeUndefined();
    expect(Object.values(out.verdicts)).toContain('APPLIES');
  });
});

describe('needsCloudRetry', async () => {
  const { needsCloudRetry } = await import('./screening');
  const { summarize } = await import('../../domain');
  const summary = summarize(facts, '2026-11-15');
  const known = summary.lines.find((l) => !l.unknown)?.factId ?? '';
  const unknownFact = summary.lines.find((l) => l.unknown)?.factId ?? '';
  const q = { label: 'q1', qhash: 'h', question: 'Q?', facts: [known] };
  const v = (reason: string, verdict = 'UNKNOWN') =>
    ({ label: 'q1', qhash: 'h', verdict, reason, facts: [], cacheable: true }) as never;

  it('keeps accepted answers', () => {
    expect(needsCloudRetry(v('ACCEPTED', 'APPLIES'), q, summary)).toBe(false);
  });
  it('retries anything the validator rejected, or a missing answer', () => {
    expect(needsCloudRetry(v('UNCITED'), q, summary)).toBe(true);
    expect(needsCloudRetry(undefined, q, summary)).toBe(true);
  });
  it('retries Unknown only when every fact the question needs is known', () => {
    expect(needsCloudRetry(v('MODEL_UNKNOWN'), q, summary)).toBe(true);
    expect(
      needsCloudRetry(v('MODEL_UNKNOWN'), { ...q, facts: [known, unknownFact] }, summary),
    ).toBe(false);
  });
});

describe('screening orchestrator: questions rules can settle', () => {
  const ECOG_QHASH = 'sha256:settle-ecog-0-2';
  const question =
    'The patient has an ECOG performance status of 0-2, or a Lansky or Karnofsky performance status of at least 50%.';
  const withEcogQuestion = programs.map((p) =>
    p.nctId === 'NCT99000002'
      ? {
          ...p,
          soft: [
            ...p.soft,
            {
              id: 's9',
              kind: 'INCLUSION' as const,
              span: 'ECOG 0-2, or Lansky/Karnofsky >= 50%',
              question,
              plainQuestion: question,
              facts: ['ecog'],
              qhash: ECOG_QHASH,
            },
          ],
        }
      : p,
  );
  const asked = (judge: JudgePort) =>
    vi.mocked(judge.judge).mock.calls.flatMap(([, batch]) => batch.questions.map((q) => q.qhash));

  it('answers them by rules before any model call, and reports which', async () => {
    const judge = answering('UNKNOWN');
    const out = await runScreening({
      ...base,
      programs: withEcogQuestion,
      mode: 'DEVICE_ONLY',
      judge,
    });
    expect(out.verdicts[ECOG_QHASH]).toBe('APPLIES');
    expect(asked(judge)).not.toContain(ECOG_QHASH);
    expect(asked(judge).length).toBeGreaterThan(0);
    expect(out.settledByRules).toEqual([ECOG_QHASH]);
    expect(out.stats.settledByRules).toBe(1);
    expect(out.stats.questions).toBe(asked(judge).length);
  });

  it('settles them even when no model is available', async () => {
    const judge: JudgePort = {
      judge: vi.fn(
        async () => ({ reply: { kind: 'ERROR', error: 'SDK' }, source: null }) as JudgeResult,
      ),
    };
    const out = await runScreening({
      ...base,
      programs: withEcogQuestion,
      mode: 'DEVICE_ONLY',
      judge,
    });
    expect(out.stats.rulesOnly).toBe(true);
    expect(out.verdicts).toEqual({ [ECOG_QHASH]: 'APPLIES' });
  });

  it('settles a cached Unknown (a model that couldn’t tell), never a real answer', async () => {
    const out = await runScreening({
      ...base,
      programs: withEcogQuestion,
      verdicts: { [ECOG_QHASH]: 'UNKNOWN' },
      mode: 'DEVICE_ONLY',
      judge: answering('UNKNOWN'),
    });
    expect(out.verdicts[ECOG_QHASH]).toBe('APPLIES');
    expect(out.settledByRules).toEqual([ECOG_QHASH]);
    expect(out.sources[ECOG_QHASH]).toBe('RULES');
    const kept = await runScreening({
      ...base,
      programs: withEcogQuestion,
      verdicts: { [ECOG_QHASH]: 'DOES_NOT_APPLY' },
      mode: 'DEVICE_ONLY',
      judge: answering('UNKNOWN'),
    });
    expect(kept.verdicts[ECOG_QHASH]).toBe('DOES_NOT_APPLY');
    expect(kept.settledByRules).toEqual([]);
  });
});
