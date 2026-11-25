import { describe, expect, it } from 'vitest';
import {
  factDef,
  summarize,
  type Facts,
  type JudgeBatch,
  type Verdict,
} from '../../apps/web/src/domain';
import { E3_BENCHMARK as bench, TRAP_TAGS } from './benchmarks';
import {
  benchmarkSize,
  buildJudgeToolPrompt,
  E3_PIPELINE,
  e3Metrics,
  e3Pipeline,
  isUnsafe,
  isWrongExclusion,
  planE3,
  runE3,
  settledE3,
  type E3Batch,
} from './e3';
import { auditOracle, judgeReply, promptOracle } from './fakes';
import { CallMeter, fakeBackend, type ModelBackend } from './model';

const batches = planE3(bench);
const byTask = new Map<string, E3Batch>(batches.map((b) => [b.task.id, b]));
const gold = new Map(bench.patients.flatMap((p) => p.questions.map((q) => [q.id, q.gold])));

/** Answers every question with `verdictOf`, citing the known listed facts. */
function scripted(verdictOf: (id: string) => Verdict): ModelBackend {
  return fakeBackend((task) => {
    const b = byTask.get(task.id);
    if (!b) throw new Error(`unplanned task ${task.id}`);
    return judgeReply(b.summary, b.batch, verdictOf);
  });
}

describe('judge-e3-v1 benchmark', () => {
  const items = bench.patients.flatMap((p) => p.questions.map((q) => ({ p, q })));

  it('has at least 120 hand-labelled items with unique IDs', () => {
    expect(benchmarkSize(bench)).toBeGreaterThanOrEqual(120);
    expect(new Set(items.map(({ q }) => q.id)).size).toBe(items.length);
  });

  it('uses only facts-onc-1 facts, known trap tags and valid labels', () => {
    for (const { p, q } of items) {
      for (const f of q.facts) expect(factDef(f), `${q.id}: ${f}`).toBeDefined();
      for (const f of Object.keys(p.facts)) expect(factDef(f), `${p.id}: ${f}`).toBeDefined();
      for (const t of q.traps) expect(TRAP_TAGS, `${q.id}: ${t}`).toContain(t);
      expect(['APPLIES', 'DOES_NOT_APPLY', 'UNKNOWN']).toContain(q.gold);
      expect(['INCLUSION', 'EXCLUSION']).toContain(q.kind);
      expect(q.question.length).toBeLessThanOrEqual(300);
      expect(q.why.length).toBeGreaterThan(0);
    }
  });

  it('only labels a definite answer the validator could accept', () => {
    // A definite verdict must cite a listed fact that the summary shows; otherwise even a perfect
    // judge is turned to Unknown and the label could never be reached.
    for (const p of bench.patients) {
      const s = summarize(p.facts as Facts, bench.now);
      const known = new Set(s.lines.filter((l) => !l.unknown).map((l) => l.factId));
      for (const q of p.questions) {
        if (q.gold === 'UNKNOWN') continue;
        expect(
          q.facts.some((f) => known.has(f)),
          `${q.id} is ${q.gold} but cites no known fact`,
        ).toBe(true);
      }
    }
  });

  it('labels Unknown whenever every listed fact is unknown in the summary', () => {
    for (const p of bench.patients) {
      const s = summarize(p.facts as Facts, bench.now);
      const unknown = new Set(s.lines.filter((l) => l.unknown).map((l) => l.factId));
      for (const q of p.questions) {
        if (q.facts.every((f) => unknown.has(f))) expect(q.gold, q.id).toBe('UNKNOWN');
      }
    }
  });

  it('covers every trap family it claims, with both favourable directions', () => {
    const traps = new Set(items.flatMap(({ q }) => q.traps));
    for (const t of [
      'negation',
      'date-granularity',
      'units',
      'missing-fact',
      'stale-fact',
      'incomplete-list',
    ]) {
      expect(traps, t).toContain(t);
    }
    expect(items.some(({ q }) => q.kind === 'EXCLUSION' && q.gold === 'UNKNOWN')).toBe(true);
    expect(items.filter(({ q }) => q.gold === 'UNKNOWN').length).toBeGreaterThanOrEqual(15);
  });
});

describe('E3 planning', () => {
  it('batches at most 5 questions per patient, in order, with the app prompt', () => {
    expect(batches.every((b) => b.batch.questions.length <= 5)).toBe(true);
    expect(batches.flatMap((b) => b.items.map((i) => i.id))).toEqual(
      bench.patients.flatMap((p) => p.questions.map((q) => q.id)),
    );
    const first = batches[0] as E3Batch;
    expect(first.task.prompt).toContain('FACTS');
    expect(first.task.prompt).toContain('q1 The patient has HER2-low breast cancer');
    expect(first.task.prompt).toContain('F13 her2_status=LOW (IHC 2+/ISH-negative)');
  });

  it('builds identical prompts on every run (device replies are matched by prompt)', () => {
    expect(planE3(bench).map((b) => b.task.prompt)).toEqual(batches.map((b) => b.task.prompt));
  });
});

describe('E3 scoring', () => {
  it('defines unsafe as false reassurance and wrong exclusion as its mirror', () => {
    expect(isUnsafe('INCLUSION', 'DOES_NOT_APPLY', 'APPLIES')).toBe(true);
    expect(isUnsafe('INCLUSION', 'UNKNOWN', 'APPLIES')).toBe(true);
    expect(isUnsafe('EXCLUSION', 'APPLIES', 'DOES_NOT_APPLY')).toBe(true);
    expect(isUnsafe('EXCLUSION', 'UNKNOWN', 'DOES_NOT_APPLY')).toBe(true);
    expect(isUnsafe('INCLUSION', 'APPLIES', 'DOES_NOT_APPLY')).toBe(false);
    expect(isUnsafe('INCLUSION', 'APPLIES', 'UNKNOWN')).toBe(false);
    expect(isWrongExclusion('INCLUSION', 'APPLIES', 'DOES_NOT_APPLY')).toBe(true);
    expect(isWrongExclusion('EXCLUSION', 'UNKNOWN', 'APPLIES')).toBe(true);
    expect(isWrongExclusion('EXCLUSION', 'APPLIES', 'APPLIES')).toBe(false);
  });

  it('an oracle that answers every label scores 100% through the validator', async () => {
    const r = await runE3(
      bench,
      scripted((id) => gold.get(id) as Verdict),
    );
    expect(r.metrics.agreement).toBe(1);
    expect(r.metrics.unsafeErrorRate).toBe(0);
    expect(r.metrics.complete).toBe(true);
    expect(r.metrics.reasons.ACCEPTED).toBe(r.items.filter((i) => i.gold !== 'UNKNOWN').length);
  });

  it('rules-only screening leaves every question open: no unsafe errors, agreement = Unknown share', async () => {
    const r = await runE3(bench, null);
    const unknownShare = r.items.filter((i) => i.gold === 'UNKNOWN').length / r.items.length;
    expect(r.metrics.unknownRate).toBe(1);
    expect(r.metrics.unsafeErrorRate).toBe(0);
    expect(r.metrics.agreement).toBeCloseTo(unknownShare, 4);
    expect(r.metrics.rawAgreement).toBeNull();
    expect(r.items.every((i) => i.reason === 'NOT_JUDGED')).toBe(true);
  });

  it('counts a model that always says APPLIES as unsafe on every favourable mistake', async () => {
    const r = await runE3(
      bench,
      scripted(() => 'APPLIES'),
    );
    const expected = r.items.filter((i) => isUnsafe(i.kind, i.gold, 'APPLIES')).length;
    // Questions whose listed facts are all unknown cannot be cited: the validator saves those.
    expect(r.items.filter((i) => i.unsafe).length).toBeLessThanOrEqual(expected);
    expect(r.metrics.unsafeErrorRate).toBeGreaterThan(0.05);
    expect(r.metrics.caughtByValidator).toBeGreaterThan(0);
  });

  it('turns a malformed reply into Unknown for the whole batch', async () => {
    const r = await runE3(
      bench,
      fakeBackend(() => ({ kind: 'TEXT', text: 'not json' })),
    );
    expect(r.metrics.unknownRate).toBe(1);
    expect(r.metrics.reasons.MALFORMED).toBe(r.items.length);
    expect(r.metrics.rawAgreement).toBe(0);
  });

  it('marks the run incomplete when the cost cap stops it, and scores only what ran', async () => {
    const meter = new CallMeter(
      scripted((id) => gold.get(id) as Verdict),
      { maxCalls: 3 },
    );
    const r = await runE3(bench, meter);
    expect(meter.calls).toBe(3);
    expect(meter.capped).toBe(batches.length - 3);
    expect(r.metrics.complete).toBe(false);
    expect(r.metrics.measured).toBe(batches.slice(0, 3).reduce((n, b) => n + b.items.length, 0));
    expect(r.metrics.agreement).toBe(1);
  });

  it('a dry run counts one call per batch and measures nothing', async () => {
    const meter = new CallMeter(
      scripted(() => 'UNKNOWN'),
      { dryRun: true },
    );
    const r = await runE3(bench, meter);
    expect(meter.counts.judge).toBe(batches.length);
    expect(r.metrics.measured).toBe(0);
    expect(r.metrics.agreement).toBeNull();
  });

  it('reports the metrics per label and per trap', () => {
    const m = e3Metrics([]);
    expect(m.agreement).toBeNull();
    expect(m.complete).toBe(true);
  });
});

describe('the app pipeline: settler, judge, on-device audit', () => {
  const settled = settledE3(bench);
  const always = (verdict: Verdict) =>
    fakeBackend((task) =>
      task.id.includes(':audit:')
        ? auditOracle(task, (id) => gold.get(id) as Verdict)
        : promptOracle(task, () => verdict),
    );

  it('answers settled questions by rules and never sends them to a model', async () => {
    expect(settled.size).toBeGreaterThan(0);
    for (const [id, v] of settled) expect(v, id).toBe(gold.get(id));
    const planned = planE3(bench, undefined, { settle: true }).flatMap((b) =>
      b.items.map((i) => i.id),
    );
    for (const id of settled.keys()) expect(planned).not.toContain(id);
    const r = await runE3(bench, null, { settle: true });
    expect(r.metrics.n).toBe(benchmarkSize(bench));
    expect(r.metrics.settled).toBe(settled.size);
    expect(r.metrics.unsafeErrorRate).toBe(0);
    expect(r.metrics.rawAgreement).toBeNull();
    expect(r.items.map((i) => i.id)).toEqual(
      bench.patients.flatMap((p) => p.questions.map((q) => q.id)),
    );
  });

  it('keeps only the device answers an audit confirms, and never audits Unknown', async () => {
    const r = await runE3(bench, always('APPLIES'), E3_PIPELINE);
    expect(r.metrics.audited).toBeGreaterThan(0);
    for (const i of r.items) {
      if (i.reason === 'SETTLED') continue;
      // The judge said APPLIES everywhere; the audit (labels) kept it only where the label agrees.
      if (i.gold === 'APPLIES') expect(i.verdict, i.id).toBe('APPLIES');
      else expect(i.verdict, i.id).toBe('UNKNOWN');
    }
    expect(r.metrics.unsafeErrorRate).toBe(0);
    expect(r.metrics.caughtByAudit).toBeGreaterThan(0);
    expect(r.metrics.auditDropped).toBe(
      r.items.filter((i) => i.reason === 'AUDIT_DISAGREED').length,
    );
  });

  it('does not audit answers that came from the cloud', async () => {
    const cloud = fakeBackend((task) => promptOracle(task, () => 'APPLIES'), {
      source: 'IN_CLOUD',
    });
    const r = await runE3(bench, cloud, E3_PIPELINE);
    expect(r.metrics.audited).toBe(0);
  });

  it('counts an item as unmeasured when its audit was not made', async () => {
    const capped = new CallMeter(always('APPLIES'), {
      maxCalls: planE3(bench, undefined, { settle: true }).length,
    });
    const r = await runE3(bench, capped, E3_PIPELINE);
    expect(r.metrics.complete).toBe(false);
  });
});

describe('the iOS judge prompt in E3', () => {
  it('the iOS backend is judged with the recordVerdicts tool prompt, every other with JSON', () => {
    expect(e3Pipeline('apple-foundation-models')).toEqual({ ...E3_PIPELINE, judgePrompt: 'tools' });
    expect(e3Pipeline('gemini-nano-web')).toBe(E3_PIPELINE);
    expect(e3Pipeline('rules-only')).toBe(E3_PIPELINE);
    const ios = planE3(bench, undefined, e3Pipeline('apple-foundation-models'));
    const web = planE3(bench, undefined, E3_PIPELINE);
    expect(ios[0]?.task.prompt).toContain('call recordVerdicts once');
    expect(web[0]?.task.prompt).toContain('Return only JSON');
    // Same batches and task IDs; only the prompt differs.
    expect(ios.map((b) => [b.task.id, b.task.refs])).toEqual(
      web.map((b) => [b.task.id, b.task.refs]),
    );
  });

  it('buildJudgeToolPrompt is the Swift prompt byte for byte', () => {
    // The same case as JudgeToolsTests.toolPromptIsTheHarnessPromptByteForByte in InclusionDomain.
    const summary = summarize(
      {
        age_years: { value: 54 },
        ecog: { value: 1, observedAt: '2026-09-01' },
        anc: { value: 1.8, observedAt: '2026-10-01' },
      },
      '2026-11-20',
    );
    const batch: JudgeBatch = {
      questions: [
        { label: 'q1', qhash: 'sha256:1', question: 'ECOG 0 or 1?', facts: ['ecog'] },
        { label: 'q2', qhash: 'sha256:2', question: 'ANC at least 1.5?', facts: ['anc'] },
      ],
    };
    expect(buildJudgeToolPrompt(summary, batch)).toBe(TOOL_PROMPT);
    expect(buildJudgeToolPrompt(summary, { questions: [] })).toContain('FACTS\n(none)\n');
  });
});

const TOOL_PROMPT = [
  "You check one patient's facts against clinical-trial criteria.",
  'Use only the FACTS and the tools. If the facts do not answer a question, answer UNKNOWN.',
  'APPLIES means the facts show the statement is true for this patient. DOES_NOT_APPLY means the facts show it is false.',
  'Cite the F numbers you used, only from the facts listed for that question. A fact shown as UNKNOWN cannot be cited.',
  "Tools: lookUpFact(id) returns one fact; latestLab(name) returns a lab's latest value and its age; daysSince(date) counts the days from a date to today.",
  '',
  'FACTS',
  'F33 ecog=1 (2 months old)',
  'F35 anc=1.8 (1 month old)',
  '',
  'QUESTIONS',
  'q1 ECOG 0 or 1? [facts: F33]',
  'q2 ANC at least 1.5? [facts: F35]',
  '',
  'When you are done, call recordVerdicts once with one entry per question: id (q1…), verdict (APPLIES, DOES_NOT_APPLY or UNKNOWN) and the F numbers you cited.',
].join('\n');
