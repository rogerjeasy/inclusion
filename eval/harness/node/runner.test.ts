import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Verdict } from '../../../apps/web/src/domain';
import { E3_BENCHMARK } from '../benchmarks';
import { DEVICE_RUN_FORMAT, Recorder } from '../device';
import { E3_PIPELINE, runE3 } from '../e3';
import { auditOracle, promptOracle } from '../fakes';
import { fakeBackend, type ModelBackend } from '../model';
import { RUN_FORMAT, type ReportCard } from '../report';
import { cloudErrorCode } from './cloud';
import { ALL_BENCHMARKS, latestResults, runEval, type RunOptions } from './runner';

const gold = new Map(E3_BENCHMARK.patients.flatMap((p) => p.questions.map((q) => [q.id, q.gold])));
const NOW = new Date('2026-11-18T21:00:00.000Z');

function options(dir: string, over: Partial<RunOptions> = {}): RunOptions {
  writeFileSync(join(dir, 'RESULTS.md'), '# Evaluation results\n\nHand-written model selection.\n');
  return {
    backend: 'rules-only',
    only: ALL_BENCHMARKS,
    dryRun: false,
    maxCalls: 300,
    passes: 1,
    write: true,
    resultsDir: join(dir, 'results'),
    resultsMd: join(dir, 'RESULTS.md'),
    now: () => NOW,
    log: () => {},
    makeCloud: async () => {
      throw new Error('no cloud in tests');
    },
    ...over,
  };
}

const card = (dir: string) =>
  JSON.parse(readFileSync(join(dir, 'results', 'report-card.json'), 'utf8')) as ReportCard;

describe('run-eval', () => {
  it('rules-only measures E2-E4, leaves E1 unmeasured and publishes the rules-only row', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-'));
    const out = await runEval(options(dir));
    expect(out.result.calls.total).toBe(0);
    expect(out.result.e1).toEqual({ notMeasured: expect.stringContaining('cloud model') });
    expect(out.cardBlocker).toBeNull();
    expect(readdirSync(join(dir, 'results')).sort()).toEqual([
      '2026-11-18-rules-only.json',
      'report-card.json',
    ]);
    const rows = card(dir).rows;
    expect(rows.find((r) => r.backend === 'rules-only')?.status).toBe('measured');
    expect(rows.filter((r) => r.status === 'not-measured')).toHaveLength(4);
    const md = readFileSync(join(dir, 'RESULTS.md'), 'utf8');
    expect(md).toContain('Hand-written model selection.');
    expect(md).toContain('E1-E4 evaluation');
    expect(latestResults(join(dir, 'results')).map((r) => r.backend)).toEqual(['rules-only']);
  });

  it('a cloud dry run counts calls, calls nothing and writes nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-'));
    let made = 0;
    const cloud: ModelBackend = {
      id: 'cloud-judge',
      model: 'test',
      call: async () => {
        made++;
        return { reply: { kind: 'ERROR', error: 'SDK' }, source: null };
      },
    };
    const out = await runEval(
      options(dir, { backend: 'cloud', dryRun: true, makeCloud: async () => cloud }),
    );
    expect(made).toBe(0);
    expect(out.result.calls.judge).toBeGreaterThan(20);
    expect(out.result.calls.lens).toBe(76);
    expect(out.result.calls.compile).toBe(8);
    expect(out.written).toEqual([]);
  });

  it('a capped cloud run is written but never reaches the report card', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-'));
    const cloud: ModelBackend = {
      ...fakeBackend((t) => promptOracle(t, (id) => (gold.get(id) ?? 'UNKNOWN') as Verdict), {
        source: 'IN_CLOUD',
      }),
      id: 'cloud-judge',
    };
    const out = await runEval(
      options(dir, { backend: 'cloud', only: ['e3'], maxCalls: 5, makeCloud: async () => cloud }),
    );
    expect(out.result.calls.capped).toBeGreaterThan(0);
    expect(out.cardBlocker).toMatch(/measured/);
    expect(card(dir).rows.find((r) => r.backend === 'cloud-judge')?.status).toBe('not-measured');
  });

  it('the fake backend scores the oracle at 100% and writes nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-'));
    const out = await runEval(options(dir, { backend: 'fake' }));
    expect(out.result.e3?.metrics.agreement).toBe(1);
    expect(out.result.e4?.metrics.groupAgreement).toBe(1);
    expect(out.result.e2?.readers.model?.metrics.accuracy).toBe(1);
    expect(out.result.e1 && 'metrics' in out.result.e1 && out.result.e1.metrics.hardRecall).toBe(1);
    expect(out.written).toEqual([]);
  });

  it('imports a device file and publishes its row', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-'));
    const rec = new Recorder(
      fakeBackend(
        (t) =>
          t.id.includes(':audit:')
            ? auditOracle(t, (id) => gold.get(id) as Verdict)
            : promptOracle(t, (id) => gold.get(id) as Verdict),
        { model: 'Gemini Nano (test)', source: 'ON_DEVICE' },
      ),
    );
    // Recorded as the on-device runner records it: settler first, then judge and audit.
    await runE3(E3_BENCHMARK, rec, E3_PIPELINE);
    const file = join(dir, 'device-run.json');
    writeFileSync(
      file,
      JSON.stringify({
        format: DEVICE_RUN_FORMAT,
        backend: 'gemini-nano-web',
        model: rec.model,
        device: 'Chrome 142 on macOS',
        startedAt: NOW.toISOString(),
        finishedAt: NOW.toISOString(),
        benchmarks: [E3_BENCHMARK.id],
        replies: rec.replies,
      }),
    );
    const out = await runEval(options(dir, { backend: 'device', importFile: file }));
    expect(out.result.backend).toBe('gemini-nano-web');
    expect(out.result.e2).toBeUndefined();
    expect(out.cardBlocker).toBeNull();
    const row = card(dir).rows.find((r) => r.backend === 'gemini-nano-web');
    expect(row).toMatchObject({ status: 'measured', agreement: 1, model: 'Gemini Nano (test)' });
  });
});

describe('latestResults', () => {
  it('keeps each benchmark from the newest file that has it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'harness-'));
    const run = (finishedAt: string, keys: Record<string, unknown>) => ({
      format: RUN_FORMAT,
      backend: 'gemini-nano-web',
      model: 'm',
      startedAt: finishedAt,
      finishedAt,
      calls: { judge: 0, lens: 0, compile: 0, total: 0, capped: 0 },
      ...keys,
    });
    writeFileSync(
      join(dir, '2026-11-20-gemini-nano-web.json'),
      JSON.stringify(run('2026-11-20T10:00:00Z', { e2: { old: true }, e3: { old: true } })),
    );
    writeFileSync(
      join(dir, '2026-11-25-gemini-nano-web.json'),
      JSON.stringify(run('2026-11-25T10:00:00Z', { e3: { old: false } })),
    );
    const got = latestResults(dir) as unknown as Record<string, unknown>[];
    expect(got.map((r) => [r.finishedAt, 'e2' in r, 'e3' in r])).toEqual([
      ['2026-11-20T10:00:00Z', true, false],
      ['2026-11-25T10:00:00Z', false, true],
    ]);
  });
});

describe('cloud errors', () => {
  it('maps SDK errors to codes without keeping their text', () => {
    expect(cloudErrorCode(new Error('[429 ] RESOURCE_EXHAUSTED spend cap'))).toBe('QUOTA');
    expect(cloudErrorCode(new Error('timeout'))).toBe('TIMEOUT');
    expect(cloudErrorCode(new Error('503 Service Unavailable'))).toBe('BUSY');
    expect(cloudErrorCode('weird')).toBe('SDK');
  });
});
