import { describe, expect, it } from 'vitest';
import type { Verdict } from '../../../apps/web/src/domain';
import type { E3Batch } from '../e3';
import { judgeReply } from '../fakes';
import type { ModelAnswer, ModelReply } from '../model';
import type { TrialGptData, TrialGptPair } from '../trialgpt';
import {
  ARM_COMMANDS,
  latestRuns,
  renderTrialGptSection,
  spliceTrialGpt,
  TRIALGPT_BEGIN,
  TRIALGPT_END,
} from '../trialgptReport';
import {
  deviceFailed,
  runTrialGpt,
  type CachedReply,
  type LiveJudge,
  type ReplyCache,
  type TrialGptRunOptions,
  type TrialGptRunResult,
} from './trialgptRun';

// Two synthetic patients; seven soft criteria (two batches for p-1, one for p-2) and two rules.
const pair = (id: number, patient: string, criterion: string, gold: Verdict): TrialGptPair => ({
  id: `tg-${id}`,
  annotationId: id,
  patient,
  trial: 'NCT1',
  kind: 'INCLUSION',
  criterion,
  label:
    gold === 'APPLIES'
      ? 'included'
      : gold === 'UNKNOWN'
        ? 'not enough information'
        : 'not included',
  gold,
  gpt4: gold,
  gpt4Label:
    gold === 'APPLIES'
      ? 'included'
      : gold === 'UNKNOWN'
        ? 'not enough information'
        : 'not included',
  split: 'test',
  training: true,
});
const DATA: TrialGptData = {
  pairs: [
    pair(1, 'p-1', 'Age 18 years or older', 'APPLIES'),
    pair(2, 'p-2', 'Female sex', 'DOES_NOT_APPLY'),
    ...[3, 4, 5, 6, 7, 8].map((i) => pair(i, 'p-1', `Soft criterion ${i}`, 'UNKNOWN')),
    pair(9, 'p-2', 'Soft criterion 9', 'APPLIES'),
  ],
  notes: new Map([
    ['p-1', '0. A 58-year-old woman presents with chest pain.'],
    ['p-2', '0. A 44 yo male presents with a cough.'],
  ]),
  dropped: [],
};
const gold = new Map(DATA.pairs.map((p) => [p.id, p.gold]));

function memoryCache(): ReplyCache & { size: () => number } {
  const m = new Map<string, CachedReply>();
  return { get: (k) => m.get(k), put: (k, v) => void m.set(k, v), size: () => m.size };
}

/** A judge that answers with the label (an oracle), or with `reply` when given. */
function judge(
  source: 'ON_DEVICE' | 'IN_CLOUD',
  calls: E3Batch[],
  reply?: (b: E3Batch, n: number) => ModelReply,
): LiveJudge {
  return {
    model: source === 'ON_DEVICE' ? 'Gemini Nano (test)' : 'cloud-test',
    async ask(b): Promise<ModelAnswer> {
      calls.push(b);
      const r =
        reply?.(b, calls.length) ?? judgeReply(b.summary, b.batch, (q) => gold.get(q) ?? 'UNKNOWN');
      return { reply: r, source: r.kind === 'ERROR' ? null : source, ms: 5 };
    },
  };
}

const never = async (): Promise<never> => {
  throw new Error('must not be opened');
};

function options(over: Partial<TrialGptRunOptions>): TrialGptRunOptions {
  return {
    data: DATA,
    arm: 'rules',
    facts: 'rules',
    split: 'test',
    cloudModel: 'cloud-test',
    annotatorModel: 'annotator-test',
    openDevice: never,
    openCloud: never,
    openAnnotator: never,
    cache: memoryCache(),
    settler: null,
    maxCalls: 300,
    dryRun: false,
    prices: { inPerM: 0.1, outPerM: 0.4 },
    now: () => new Date('2026-11-24T10:00:00Z'),
    log: () => {},
    ...over,
  };
}

describe('runTrialGpt', () => {
  it('rules arm: decides hard rules with the engine, leaves the rest open, calls nothing', async () => {
    const r = await runTrialGpt(options({}));
    expect(r.routes).toEqual({ RULE: 2, SOFT: 7 });
    const byId = new Map(r.items.map((i) => [i.id, i]));
    expect(byId.get('tg-1')).toMatchObject({ verdict: 'APPLIES', by: 'RULE' });
    expect(byId.get('tg-2')).toMatchObject({ verdict: 'DOES_NOT_APPLY', by: 'RULE' });
    expect(byId.get('tg-3')).toMatchObject({
      verdict: 'UNKNOWN',
      by: 'NONE',
      reason: 'NOT_JUDGED',
    });
    expect(r.metrics).toMatchObject({ measured: 9, complete: true, unsafe: 0 });
    expect(r.estimate.cloudCalls).toBe(0);
  });

  it('uses the settler before any judge, when the checkout has one', async () => {
    const r = await runTrialGpt(
      options({ settler: (q) => (q === 'Soft criterion 9' ? 'APPLIES' : null) }),
    );
    expect(r.items.find((i) => i.id === 'tg-9')).toMatchObject({
      by: 'SETTLER',
      verdict: 'APPLIES',
    });
    expect(r.settler).toBe(true);
  });

  it('cloud dry run: counts the batches and estimates tokens and cost, calls nothing', async () => {
    const r = await runTrialGpt(options({ arm: 'cloud', dryRun: true }));
    expect(r.calls.cloud).toMatchObject({ wouldCall: 3, live: 0 });
    expect(r.estimate.cloudCalls).toBe(3);
    expect(r.estimate.inputTokens).toBeGreaterThan(0);
    expect(r.estimate.outputTokens).toBe(7 * 40);
    expect(r.estimate.usd).toBeGreaterThan(0);
    expect(r.metrics.complete).toBe(false);
  });

  it('caches every reply: a second run makes no call', async () => {
    const cache = memoryCache();
    const calls: E3Batch[] = [];
    const first = await runTrialGpt(
      options({ arm: 'cloud', cache, openCloud: async () => judge('IN_CLOUD', calls) }),
    );
    expect(calls).toHaveLength(3);
    expect(first.metrics).toMatchObject({ complete: true, agreement: 1, unsafe: 0 });
    expect(cache.size()).toBe(3);
    const again = await runTrialGpt(options({ arm: 'cloud', cache, openCloud: never }));
    expect(again.calls.cloud).toMatchObject({ hits: 3, live: 0 });
    expect(again.metrics.agreement).toBe(1);
  });

  it('stops at MAX_CALLS and marks the rest unmeasured', async () => {
    const calls: E3Batch[] = [];
    const r = await runTrialGpt(
      options({ arm: 'cloud', maxCalls: 1, openCloud: async () => judge('IN_CLOUD', calls) }),
    );
    expect(calls).toHaveLength(1);
    expect(r.calls.cloud).toMatchObject({ live: 1, capped: 2 });
    expect(r.metrics.complete).toBe(false);
  });

  it('stops calling the cloud at the spend cap (429), and never caches it', async () => {
    const calls: E3Batch[] = [];
    const lines: string[] = [];
    const cache = memoryCache();
    const r = await runTrialGpt(
      options({
        arm: 'cloud',
        cache,
        log: (l) => lines.push(l),
        openCloud: async () => judge('IN_CLOUD', calls, () => ({ kind: 'ERROR', error: 'QUOTA' })),
      }),
    );
    expect(calls).toHaveLength(1);
    expect(r.calls.cloud.capped).toBe(3);
    expect(r.estimate.cloudCalls).toBe(3); // the refused call is still to make
    expect(r.metrics.measured).toBe(2); // the two hard rules
    expect(cache.size()).toBe(0);
    expect(lines.join('\n')).toContain('spend cap');
  });

  it('keeps a timeout as a measured model failure (Unknown), and caches it', async () => {
    const cache = memoryCache();
    const r = await runTrialGpt(
      options({
        arm: 'cloud',
        cache,
        openCloud: async () => judge('IN_CLOUD', [], () => ({ kind: 'ERROR', error: 'TIMEOUT' })),
      }),
    );
    expect(r.metrics.complete).toBe(true);
    expect(r.metrics.reasons.MODEL_ERROR).toBe(7);
    expect(cache.size()).toBe(3);
  });

  it('device arm: an answer that did not come from the device is not a measurement', async () => {
    const device: LiveJudge = {
      model: 'Gemini Nano (test)',
      ask: async () => ({ reply: { kind: 'TEXT', text: '[]' }, source: 'IN_CLOUD' }),
    };
    const r = await runTrialGpt(options({ arm: 'device', openDevice: async () => device }));
    expect(r.metrics.measured).toBe(2);
    expect(r.models.device).toBe('Gemini Nano (test)');
  });

  it('device arm: without Chrome the batches stay unmeasured, and the run says so', async () => {
    const lines: string[] = [];
    const r = await runTrialGpt(
      options({
        arm: 'device',
        log: (l) => lines.push(l),
        openDevice: async () => {
          throw new Error('the on-device model is not ready');
        },
      }),
    );
    expect(r.metrics.complete).toBe(false);
    expect(r.calls.device.wouldCall).toBe(3);
    expect(lines.join('\n')).toContain('device: not available');
  });

  it('hybrid: asks the cloud only for the batches the device failed', async () => {
    const deviceCalls: E3Batch[] = [];
    const cloudCalls: E3Batch[] = [];
    const r = await runTrialGpt(
      options({
        arm: 'hybrid',
        openDevice: async () =>
          judge('ON_DEVICE', deviceCalls, (b, n) =>
            n === 1
              ? { kind: 'TEXT', text: 'not json' }
              : judgeReply(b.summary, b.batch, () => 'UNKNOWN'),
          ),
        openCloud: async () => judge('IN_CLOUD', cloudCalls),
      }),
    );
    expect(deviceCalls).toHaveLength(3);
    expect(cloudCalls).toHaveLength(1);
    expect(r.hybridRetries).toBe(1);
    const sources = new Set(r.items.filter((i) => i.by === 'JUDGE').map((i) => i.source));
    expect(sources).toEqual(new Set(['ON_DEVICE', 'IN_CLOUD']));
  });

  it('hybrid dry run: counts known failovers, and an upper bound for unanswered device batches', async () => {
    const r = await runTrialGpt(options({ arm: 'hybrid', dryRun: true }));
    expect(r.estimate.cloudCalls).toBe(0);
    expect(r.estimate.cloudCallsUpperBound).toBe(3);
    expect(r.estimate.usdUpperBound).toBeGreaterThan(0);
  });

  it('annotator facts: one cached call per patient, counted under the cap', async () => {
    const dry = await runTrialGpt(options({ facts: 'annotator', dryRun: true }));
    expect(dry.calls.annotator.wouldCall).toBe(2);
    expect(dry.metrics.measured).toBe(0); // no facts yet, so nothing is measured
    const prompts: string[] = [];
    const r = await runTrialGpt(
      options({
        facts: 'annotator',
        openAnnotator: async () => ({
          model: 'annotator-test',
          async ask(prompt) {
            prompts.push(prompt);
            return { reply: { kind: 'TEXT', text: '{"facts":[]}' }, source: 'IN_CLOUD' };
          },
        }),
      }),
    );
    expect(prompts).toHaveLength(2);
    expect(r.metrics.complete).toBe(true);
  });

  it('treats an unreadable device reply as a failure, and a valid Unknown as an answer', () => {
    const b = {
      batch: { questions: [{ label: 'q1', qhash: 'x', question: 'q', facts: [] }] },
      summary: { text: '', lines: [] },
    } as unknown as E3Batch;
    const text = (t: string): ModelAnswer => ({
      reply: { kind: 'TEXT', text: t },
      source: 'ON_DEVICE',
    });
    expect(deviceFailed(b, text('not json'))).toBe(true);
    expect(deviceFailed(b, { reply: { kind: 'ERROR', error: 'TIMEOUT' }, source: null })).toBe(
      true,
    );
    expect(deviceFailed(b, text('[{"id":"q1","verdict":"UNKNOWN","facts":[]}]'))).toBe(false);
    expect(deviceFailed(b, { reply: { kind: 'ERROR', error: 'DRY_RUN' }, source: null })).toBe(
      false,
    );
  });
});

describe('the RESULTS.md table', () => {
  const run = async (over: Partial<TrialGptRunOptions>): Promise<TrialGptRunResult> =>
    runTrialGpt(options(over));

  it('says "Not measured yet" with the command for every arm without a real, complete test run', async () => {
    const dry = await run({ arm: 'cloud', dryRun: true });
    const body = renderTrialGptSection([dry]);
    for (const arm of ['rules', 'device', 'cloud', 'hybrid'] as const)
      expect(body).toContain(ARM_COMMANDS[arm]);
    expect(body.match(/Not measured yet/g)).toHaveLength(4);
  });

  it('publishes a complete test run with its intervals, and the GPT-4 reference', async () => {
    const r = await run({});
    const body = renderTrialGptSection([r]);
    expect(body.match(/Not measured yet/g)).toHaveLength(3);
    expect(body).toContain('| rules (no model) | rules | none | 9 |');
    expect(body).toContain('reference: TrialGPT GPT-4');
    expect(latestRuns([r, { ...r, split: 'dev' }, { ...r, dryRun: true }])).toHaveLength(1);
  });

  it('replaces the generated block in place, or appends it', () => {
    const md = `# Results\n\n${TRIALGPT_BEGIN}\nold\n${TRIALGPT_END}\n\nafter\n`;
    expect(spliceTrialGpt(md, 'new')).toBe(
      `# Results\n\n${TRIALGPT_BEGIN}\nnew\n${TRIALGPT_END}\n\nafter\n`,
    );
    expect(spliceTrialGpt('# Results\n', 'new')).toBe(
      `# Results\n\n${TRIALGPT_BEGIN}\nnew\n${TRIALGPT_END}\n`,
    );
  });
});
