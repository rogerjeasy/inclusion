// The one interface every evaluation backend implements. A benchmark turns its items into model
// tasks (a prompt plus the response schema the app sends with it); a backend answers them. The same
// tasks therefore run against the cloud model, an on-device model (live in the browser, or replayed
// from a file a device produced) or a scripted fake, and every reply is scored by the same code.
//
// Browser-safe: no Node imports, so the dev-only on-device runner in apps/web reuses this module.

/** The model calls Inclusion makes: judging soft questions, reading notes, compiling trials. */
export type TaskKind = 'judge' | 'lens' | 'compile';

export interface ModelTask {
  readonly kind: TaskKind;
  /** Stable within a benchmark version, e.g. `e3:p01:b1`. */
  readonly id: string;
  readonly prompt: string;
  /** The response schema the app sends with this prompt. */
  readonly schema: object;
  /** The benchmark items this task answers (item IDs or question hashes), for scripted fakes. */
  readonly refs: readonly string[];
}

/** Where the answer was computed, as the SDK reports it. */
export type ReplySource = 'ON_DEVICE' | 'IN_CLOUD';

export type ReplyError =
  /** Errors the app itself sees (JudgeReply). */
  | 'TIMEOUT'
  | 'BUSY'
  | 'QUOTA'
  | 'SDK'
  /** Harness-only: the cost cap was reached, so the call was never made. */
  | 'CAPPED'
  /** Harness-only: a dry run counts calls instead of making them. */
  | 'DRY_RUN'
  /** Replay: the device file has no reply for this task. */
  | 'MISSING'
  /** Replay: the device answered a different prompt (benchmark or prompt changed since). */
  | 'STALE'
  /** Replay: the reply did not come from the on-device model. */
  | 'NOT_ON_DEVICE';

export type ModelReply =
  | { readonly kind: 'TEXT'; readonly text: string }
  | { readonly kind: 'TOOL'; readonly args: unknown }
  | { readonly kind: 'ERROR'; readonly error: ReplyError };

export interface ModelAnswer {
  readonly reply: ModelReply;
  readonly source: ReplySource | null;
  /** Wall-clock latency of the call, when one was made. */
  readonly ms?: number;
}

/** The backends of the Model Report Card (contract C6), plus the harness's own fake. */
export type BackendId =
  | 'gemini-nano-web'
  | 'gemini-nano-android'
  | 'apple-foundation-models'
  | 'cloud-judge'
  | 'rules-only'
  | 'fake';

export interface ModelBackend {
  readonly id: BackendId;
  /** The model name, as it should appear in results. */
  readonly model: string;
  call(task: ModelTask): Promise<ModelAnswer>;
}

/** Errors that mean "this item was not measured" rather than "the model failed on it". */
export const NOT_MEASURED_ERRORS: ReadonlySet<ReplyError> = new Set([
  'CAPPED',
  'DRY_RUN',
  'MISSING',
  'STALE',
  'NOT_ON_DEVICE',
]);

export function isNotMeasured(a: ModelAnswer): boolean {
  return a.reply.kind === 'ERROR' && NOT_MEASURED_ERRORS.has(a.reply.error);
}

/** Calls per task kind, counted by the meter. */
export type CallCounts = Record<TaskKind, number>;

export interface MeterOptions {
  /** Count calls without making them (each answer is a DRY_RUN error). */
  readonly dryRun?: boolean;
  /** Cost cap: calls after this many are not made (CAPPED). */
  readonly maxCalls?: number;
}

/**
 * Wraps a backend with the harness's cost controls. Every task goes through `call`; the meter
 * counts it, and either forwards it, answers DRY_RUN, or answers CAPPED once the cap is reached.
 */
export class CallMeter implements ModelBackend {
  readonly id: BackendId;
  readonly model: string;
  readonly counts: CallCounts = { judge: 0, lens: 0, compile: 0 };
  /** Calls that were not made because of the cap. */
  capped = 0;

  constructor(
    private readonly inner: ModelBackend,
    private readonly options: MeterOptions = {},
  ) {
    this.id = inner.id;
    this.model = inner.model;
  }

  get calls(): number {
    return this.counts.judge + this.counts.lens + this.counts.compile;
  }

  async call(task: ModelTask): Promise<ModelAnswer> {
    if (this.options.dryRun) {
      this.counts[task.kind]++;
      return { reply: { kind: 'ERROR', error: 'DRY_RUN' }, source: null };
    }
    if (this.options.maxCalls !== undefined && this.calls >= this.options.maxCalls) {
      this.capped++;
      return { reply: { kind: 'ERROR', error: 'CAPPED' }, source: null };
    }
    this.counts[task.kind]++;
    return this.inner.call(task);
  }
}

/** A backend answered by a function: the `fake` backend for tests and scripted runs. */
export function fakeBackend(
  answer: (task: ModelTask) => ModelReply | Promise<ModelReply>,
  options: { readonly model?: string; readonly source?: ReplySource } = {},
): ModelBackend {
  return {
    id: 'fake',
    model: options.model ?? 'fake',
    async call(task) {
      return { reply: await answer(task), source: options.source ?? 'ON_DEVICE', ms: 0 };
    },
  };
}

/**
 * cyrb53: a fast, deterministic 53-bit string hash (not cryptographic). It identifies the exact
 * prompt a device answered, so a replayed reply is only ever scored against the same prompt.
 */
export function promptHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, '0');
}
