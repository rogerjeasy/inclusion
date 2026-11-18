import { describe, expect, it } from 'vitest';
import type { Verdict } from '../../apps/web/src/domain';
import { E3_BENCHMARK as bench } from './benchmarks';
import {
  DEVICE_RUN_FORMAT,
  DeviceRunError,
  parseDeviceRun,
  Recorder,
  replayBackend,
  type DeviceRun,
} from './device';
import { runE3 } from './e3';
import { promptOracle } from './fakes';
import { fakeBackend } from './model';

const gold = new Map(bench.patients.flatMap((p) => p.questions.map((q) => [q.id, q.gold])));
// A device model that is right except on one patient, where it always says APPLIES.
const device = fakeBackend(
  (task) =>
    promptOracle(task, (id) => (id.startsWith('p03') ? 'APPLIES' : (gold.get(id) as Verdict))),
  { model: 'Gemini Nano (test)', source: 'ON_DEVICE' },
);

async function record(): Promise<{ direct: Awaited<ReturnType<typeof runE3>>; file: DeviceRun }> {
  const rec = new Recorder(device);
  const direct = await runE3(bench, rec);
  const file = {
    format: DEVICE_RUN_FORMAT,
    backend: 'gemini-nano-web',
    model: rec.model,
    device: 'Chrome 142 on macOS',
    startedAt: '2026-11-18T20:00:00.000Z',
    finishedAt: '2026-11-18T20:05:00.000Z',
    benchmarks: [bench.id],
    replies: rec.replies,
  } as const;
  // Through JSON, as the downloaded file would be.
  return { direct, file: parseDeviceRun(JSON.parse(JSON.stringify(file))) };
}

describe('device runs', () => {
  it('replaying a recorded device run scores exactly like the live run', async () => {
    const { direct, file } = await record();
    const replay = replayBackend(file);
    const replayed = await runE3(bench, replay);
    expect(replayed.metrics).toEqual(direct.metrics);
    expect(replayed.metrics.complete).toBe(true);
    expect(replay.id).toBe('gemini-nano-web');
    expect(replayed.metrics.unsafeErrorRate).toBeGreaterThan(0);
  });

  it('never scores a reply to a different prompt', async () => {
    const { file } = await record();
    const tampered = {
      ...file,
      replies: file.replies.map((r, i) => (i === 0 ? { ...r, promptHash: '0' } : r)),
    };
    const replay = replayBackend(tampered);
    const r = await runE3(bench, replay);
    expect(replay.stats.stale).toBe(1);
    expect(r.metrics.complete).toBe(false);
  });

  it('never scores a reply that came from the cloud, and notices missing replies', async () => {
    const { file } = await record();
    const mixed = {
      ...file,
      replies: file.replies
        .slice(1)
        .map((r, i) => (i === 0 ? { ...r, source: 'IN_CLOUD' as const } : r)),
    };
    const replay = replayBackend(mixed);
    const r = await runE3(bench, replay);
    expect(replay.stats).toEqual({ missing: 1, stale: 0, notOnDevice: 1 });
    expect(r.metrics.complete).toBe(false);
  });

  it('rejects a file that is not a device run', () => {
    expect(() => parseDeviceRun({})).toThrow(DeviceRunError);
    expect(() =>
      parseDeviceRun({ format: DEVICE_RUN_FORMAT, backend: 'cloud-judge', replies: [] }),
    ).toThrow(/backend/);
    expect(() =>
      parseDeviceRun({
        format: DEVICE_RUN_FORMAT,
        backend: 'gemini-nano-web',
        model: 'm',
        device: 'd',
        startedAt: 's',
        finishedAt: 'f',
        benchmarks: [],
        replies: [
          { kind: 'judge', id: 'x', promptHash: 'h', reply: { kind: 'EVIL' }, source: null },
        ],
      }),
    ).toThrow(/reply kind/);
  });
});
