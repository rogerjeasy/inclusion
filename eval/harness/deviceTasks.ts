// The E3 tasks for a native on-device runner (the iOS one: apps/ios/InclusionInfra, DeviceRunE3).
// A runner that cannot import this TypeScript gets the planned batches as a file instead (format
// inclusion-device-tasks-1): for each judge batch its task ID, the de-identified summary, the batch,
// and the hash of the prompt the harness builds for it; for every question of the batch the audit
// task ID and prompt hash it would have, so the runner can audit whichever answers come back
// definite. The runner builds the prompts with the app's own code and writes an
// inclusion-device-run-1 file with the hash of what it actually sent; the replay (device.ts) is what
// checks that the two agree. Only synthetic patients' de-identified summaries are in the file.
import type { DeidentifiedSummary, JudgeBatch } from '../../apps/web/src/domain';
import type { DeviceBackendId } from './device';
import { auditTask, e3Pipeline, planE3, type JudgeBenchmark } from './e3';
import { promptHash } from './model';

export const DEVICE_TASKS_FORMAT = 'inclusion-device-tasks-1';

export interface DeviceAuditTask {
  readonly label: string;
  readonly id: string;
  readonly promptHash: string;
}

export interface DeviceJudgeTask {
  readonly id: string;
  readonly promptHash: string;
  readonly summary: { readonly text: string; readonly lines: DeidentifiedSummary['lines'] };
  readonly batch: JudgeBatch;
  /** One per question; the runner makes only the ones its validator picks (auditTargets). */
  readonly audits: readonly DeviceAuditTask[];
}

export interface DeviceTasks {
  readonly format: typeof DEVICE_TASKS_FORMAT;
  readonly backend: DeviceBackendId;
  readonly benchmark: string;
  /** The benchmark's date: the summaries are written as of this day, and tools count to it. */
  readonly today: string;
  readonly batches: readonly DeviceJudgeTask[];
}

/** The E3 pipeline's judge and audit tasks, as `backend`'s app runs them (e3Pipeline). */
export function deviceTasks(bench: JudgeBenchmark, backend: DeviceBackendId): DeviceTasks {
  const batches = planE3(bench, undefined, e3Pipeline(backend)).map((b): DeviceJudgeTask => ({
    id: b.task.id,
    promptHash: promptHash(b.task.prompt),
    summary: { text: b.summary.text, lines: b.summary.lines },
    batch: b.batch,
    audits: b.batch.questions.map((q) => {
      const { task } = auditTask(b, q);
      return { label: q.label, id: task.id, promptHash: promptHash(task.prompt) };
    }),
  }));
  return {
    format: DEVICE_TASKS_FORMAT,
    backend,
    benchmark: bench.id,
    today: bench.now.slice(0, 10),
    batches,
  };
}
