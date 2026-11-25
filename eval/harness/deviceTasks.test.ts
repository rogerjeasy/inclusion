import { describe, expect, it } from 'vitest';
import { auditTargets, validateJudgeReply, type Verdict } from '../../apps/web/src/domain';
import { E3_BENCHMARK as bench } from './benchmarks';
import { DEVICE_RUN_FORMAT, parseDeviceRun, replayBackend, type DeviceReply } from './device';
import { DEVICE_TASKS_FORMAT, deviceTasks, type DeviceTasks } from './deviceTasks';
import { benchmarkSize, e3Pipeline, planE3, runE3 } from './e3';
import { judgeReply } from './fakes';
import { promptHash } from './model';

const gold = new Map(bench.patients.flatMap((p) => p.questions.map((q) => [q.id, q.gold])));

/**
 * What a native runner does with the tasks file alone: judge every batch (here: the labels, as
 * recordVerdicts' arguments), then audit the answers the app's validator accepts as definite.
 */
function nativeRun(tasks: DeviceTasks, verdictOf: (qhash: string) => Verdict): DeviceReply[] {
  const replies: DeviceReply[] = [];
  for (const t of tasks.batches) {
    const summary = t.summary as unknown as Parameters<typeof validateJudgeReply>[2];
    const text = judgeReply(summary, t.batch, verdictOf);
    const args = { verdicts: JSON.parse(text.kind === 'TEXT' ? text.text : '[]') as unknown };
    const reply = { kind: 'TOOL', args } as const;
    replies.push({ kind: 'judge', id: t.id, promptHash: t.promptHash, reply, source: 'ON_DEVICE' });
    for (const q of auditTargets(validateJudgeReply(reply, t.batch, summary), t.batch)) {
      const a = t.audits.find((x) => x.label === q.label);
      if (!a) throw new Error(`no audit task for ${t.id} ${q.label}`);
      const v = verdictOf(q.qhash);
      const verdict = v === 'APPLIES' ? 'TRUE' : v === 'DOES_NOT_APPLY' ? 'FALSE' : 'UNKNOWN';
      replies.push({
        kind: 'judge',
        id: a.id,
        promptHash: a.promptHash,
        reply: { kind: 'TOOL', args: { value: '', check: '', verdict } },
        source: 'ON_DEVICE',
      });
    }
  }
  return replies;
}

const asFile = (replies: DeviceReply[]) =>
  parseDeviceRun(
    JSON.parse(
      JSON.stringify({
        format: DEVICE_RUN_FORMAT,
        backend: 'apple-foundation-models',
        model: 'Apple Foundation Models (test)',
        device: 'macOS 27',
        startedAt: '2026-11-25T20:00:00.000Z',
        finishedAt: '2026-11-25T20:05:00.000Z',
        benchmarks: [bench.id],
        replies,
      }),
    ),
  );

describe('device tasks for a native runner', () => {
  const tasks = JSON.parse(
    JSON.stringify(deviceTasks(bench, 'apple-foundation-models')),
  ) as DeviceTasks;

  it('lists every batch of the iOS pipeline, with an audit task for every question', () => {
    const planned = planE3(bench, undefined, e3Pipeline('apple-foundation-models'));
    expect(tasks.format).toBe(DEVICE_TASKS_FORMAT);
    expect(tasks.today).toBe(bench.now);
    expect(tasks.batches.map((b) => b.id)).toEqual(planned.map((b) => b.task.id));
    expect(tasks.batches.map((b) => b.promptHash)).toEqual(
      planned.map((b) => promptHash(b.task.prompt)),
    );
    for (const b of tasks.batches) {
      expect(b.audits.map((a) => a.label)).toEqual(b.batch.questions.map((q) => q.label));
      expect(b.audits.every((a) => a.id.startsWith(`${b.id}:audit:`))).toBe(true);
    }
  });

  it('a native run from the file alone replays complete, and right answers score 100%', async () => {
    const file = asFile(nativeRun(tasks, (h) => gold.get(h) as Verdict));
    const replay = replayBackend(file);
    const r = await runE3(bench, replay, e3Pipeline(file.backend));
    expect(replay.stats).toEqual({ missing: 0, stale: 0, notOnDevice: 0 });
    expect(r.metrics.n).toBe(benchmarkSize(bench));
    expect(r.metrics.complete).toBe(true);
    expect(r.metrics.agreement).toBe(1);
    expect(r.metrics.audited).toBeGreaterThan(0);
  });

  it('replies to the JSON prompt are never scored as answers to the tool prompt', async () => {
    const json = deviceTasks(bench, 'gemini-nano-web');
    const file = asFile(nativeRun(json, (h) => gold.get(h) as Verdict));
    const replay = replayBackend(file);
    const r = await runE3(bench, replay, e3Pipeline(file.backend));
    expect(replay.stats.stale).toBe(json.batches.length);
    expect(r.metrics.complete).toBe(false);
  });
});
