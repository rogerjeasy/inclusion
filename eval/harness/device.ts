// On-device backends (Gemini Nano on the web and Android, Apple Foundation Models on iOS) cannot be
// driven from Node, so a runner on the device answers the same tasks and saves only the raw model
// replies to a JSON file (format inclusion-device-run-1). The harness replays that file as a
// backend: every reply is scored here, by the same validator and scorers, never by the device.
//
// A reply is used only if it answers exactly the prompt the harness builds today (prompt hash) and
// came from the on-device model; anything else counts as not measured, so a stale or mixed file can
// never produce numbers.
//
// Browser-safe: the web runner records its replies with `Recorder`.
import {
  promptHash,
  type BackendId,
  type ModelAnswer,
  type ModelBackend,
  type ModelReply,
  type ModelTask,
  type ReplyError,
  type ReplySource,
  type TaskKind,
} from './model';

export const DEVICE_RUN_FORMAT = 'inclusion-device-run-1';

export const DEVICE_BACKENDS = [
  'gemini-nano-web',
  'gemini-nano-android',
  'apple-foundation-models',
] as const satisfies readonly BackendId[];
export type DeviceBackendId = (typeof DEVICE_BACKENDS)[number];

export interface DeviceReply {
  readonly kind: TaskKind;
  readonly id: string;
  readonly promptHash: string;
  readonly reply: ModelReply;
  readonly source: ReplySource | null;
  readonly ms?: number;
}

export interface DeviceRun {
  readonly format: typeof DEVICE_RUN_FORMAT;
  readonly backend: DeviceBackendId;
  /** The model as the device names it, e.g. "Gemini Nano (Chrome 142)". */
  readonly model: string;
  /** Platform and version only (no identifiers), e.g. "Chrome 142 on macOS". */
  readonly device: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  /** Benchmark IDs the run covered, e.g. ["judge-e3-v1"]. */
  readonly benchmarks: readonly string[];
  readonly replies: readonly DeviceReply[];
}

export class DeviceRunError extends Error {
  override readonly name = 'DeviceRunError';
}

const KINDS: readonly TaskKind[] = ['judge', 'lens', 'compile'];
const ERRORS: readonly ReplyError[] = [
  'TIMEOUT',
  'BUSY',
  'QUOTA',
  'SDK',
  'CAPPED',
  'DRY_RUN',
  'MISSING',
  'STALE',
  'NOT_ON_DEVICE',
];
const MAX_TEXT = 100_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (o: Obj, k: string): string => {
  const v = o[k];
  if (typeof v !== 'string') throw new DeviceRunError(`${k} must be a string`);
  return v;
};

function parseReply(v: unknown, at: string): ModelReply {
  if (!isObj(v)) throw new DeviceRunError(`${at}: reply must be an object`);
  if (v.kind === 'TEXT') {
    if (typeof v.text !== 'string' || v.text.length > MAX_TEXT)
      throw new DeviceRunError(`${at}: bad text reply`);
    return { kind: 'TEXT', text: v.text };
  }
  if (v.kind === 'TOOL') return { kind: 'TOOL', args: v.args };
  if (v.kind === 'ERROR' && ERRORS.includes(v.error as ReplyError))
    return { kind: 'ERROR', error: v.error as ReplyError };
  throw new DeviceRunError(`${at}: unknown reply kind`);
}

/** Checks a device file's shape. Throws DeviceRunError with a short reason. */
export function parseDeviceRun(json: unknown): DeviceRun {
  if (!isObj(json)) throw new DeviceRunError('not a JSON object');
  if (json.format !== DEVICE_RUN_FORMAT)
    throw new DeviceRunError(`format must be ${DEVICE_RUN_FORMAT}`);
  const backend = json.backend;
  if (!DEVICE_BACKENDS.includes(backend as DeviceBackendId))
    throw new DeviceRunError(`backend must be one of ${DEVICE_BACKENDS.join(', ')}`);
  if (!Array.isArray(json.replies)) throw new DeviceRunError('replies must be an array');
  if (!Array.isArray(json.benchmarks) || !json.benchmarks.every((b) => typeof b === 'string'))
    throw new DeviceRunError('benchmarks must be a list of IDs');
  const replies = json.replies.map((r, i): DeviceReply => {
    const at = `replies[${i}]`;
    if (!isObj(r)) throw new DeviceRunError(`${at} must be an object`);
    if (!KINDS.includes(r.kind as TaskKind)) throw new DeviceRunError(`${at}: bad kind`);
    const source = r.source;
    if (source !== null && source !== 'ON_DEVICE' && source !== 'IN_CLOUD')
      throw new DeviceRunError(`${at}: bad source`);
    return {
      kind: r.kind as TaskKind,
      id: str(r, 'id'),
      promptHash: str(r, 'promptHash'),
      reply: parseReply(r.reply, at),
      source,
      ...(typeof r.ms === 'number' && Number.isFinite(r.ms) && { ms: r.ms }),
    };
  });
  return {
    format: DEVICE_RUN_FORMAT,
    backend: backend as DeviceBackendId,
    model: str(json, 'model'),
    device: str(json, 'device'),
    startedAt: str(json, 'startedAt'),
    finishedAt: str(json, 'finishedAt'),
    benchmarks: json.benchmarks as string[],
    replies,
  };
}

/** Why replayed tasks were not measured. */
export interface ReplayStats {
  missing: number;
  stale: number;
  notOnDevice: number;
}

/** A backend that answers from a device file. */
export function replayBackend(run: DeviceRun): ModelBackend & { readonly stats: ReplayStats } {
  const byTask = new Map(run.replies.map((r) => [`${r.kind}:${r.id}`, r]));
  const stats: ReplayStats = { missing: 0, stale: 0, notOnDevice: 0 };
  const fail = (error: ReplyError): ModelAnswer => ({
    reply: { kind: 'ERROR', error },
    source: null,
  });
  return {
    id: run.backend,
    model: run.model,
    stats,
    async call(task: ModelTask): Promise<ModelAnswer> {
      const r = byTask.get(`${task.kind}:${task.id}`);
      if (!r) {
        stats.missing++;
        return fail('MISSING');
      }
      if (r.promptHash !== promptHash(task.prompt)) {
        stats.stale++;
        return fail('STALE');
      }
      // An on-device run whose call failed (timeout, busy) is a real result: the model was asked.
      if (r.source !== 'ON_DEVICE' && r.reply.kind !== 'ERROR') {
        stats.notOnDevice++;
        return fail('NOT_ON_DEVICE');
      }
      return { reply: r.reply, source: r.source, ...(r.ms !== undefined && { ms: r.ms }) };
    },
  };
}

/** Wraps the device's own backend and keeps every reply, for the file the runner downloads. */
export class Recorder implements ModelBackend {
  readonly id: BackendId;
  readonly model: string;
  readonly replies: DeviceReply[] = [];

  constructor(private readonly inner: ModelBackend) {
    this.id = inner.id;
    this.model = inner.model;
  }

  async call(task: ModelTask): Promise<ModelAnswer> {
    const a = await this.inner.call(task);
    this.replies.push({
      kind: task.kind,
      id: task.id,
      promptHash: promptHash(task.prompt),
      reply: a.reply,
      source: a.source,
      ...(a.ms !== undefined && { ms: Math.round(a.ms) }),
    });
    return a;
  }
}
