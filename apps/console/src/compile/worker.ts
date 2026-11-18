// The compile loop (architecture §7.1, ADR-01): lease a queue item, read its registry record, ask
// the model (ONLY_IN_CLOUD) for pass A and, for gate G4, pass B with the reworded prompt, assemble
// both deterministically, then write the candidate and remove the queue item together. Ports keep
// this testable without Firebase.
import {
  assemble,
  compareRules,
  parseCompilerOutput,
  passPrompt,
  type CompileIssue,
  type CompilePass,
  type CompilerVersion,
  type CriteriaProgram1,
  type RegistryStudy,
} from '@inclusion/trials';
import type { Pacer } from './pacer';

export interface LeasedItem {
  readonly nctId: string;
  /** Attempts including this one. */
  readonly attempts: number;
}

export interface RegistryEntry {
  readonly study: RegistryStudy;
  readonly sourceHash: string;
  readonly scopeStatus: 'IN_SCOPE' | 'WITHDRAWN';
}

/**
 * One compiled trial, as written to `candidates/{nctId}`: pass A alone, or pass A plus pass B
 * (`pass: 'AB'`), which validateCompiled compares rule by rule (gate G4). Only pass A is published.
 */
export interface Candidate {
  readonly nctId: string;
  readonly sourceHash: string;
  readonly compilerVersion: string;
  readonly model: string;
  readonly pass: 'A' | 'AB';
  readonly program: CriteriaProgram1;
  readonly issues: readonly CompileIssue[];
  readonly programB?: CriteriaProgram1;
}

export interface QueuePort {
  /** Leases the next free item for a few minutes, or undefined when none is free. */
  lease(): Promise<LeasedItem | undefined>;
  /** Writes the candidate and deletes the queue item in one batch. */
  complete(candidate: Candidate): Promise<void>;
  /** Removes an item whose trial is gone or no longer in scope. */
  drop(nctId: string): Promise<void>;
  /** Gives the item back with a backoff (or parks it after too many attempts). */
  release(item: LeasedItem, code: string): Promise<void>;
}

export interface RegistryPort {
  get(nctId: string): Promise<RegistryEntry | undefined>;
}

export type ModelErrorCode = 'QUOTA' | 'TIMEOUT' | 'BLOCKED' | 'SDK';

export class ModelError extends Error {
  constructor(readonly code: ModelErrorCode) {
    super(code);
    this.name = 'ModelError';
  }
}

export interface ModelPort {
  /** Returns the model's JSON text. Throws ModelError. */
  compile(prompt: string): Promise<string>;
}

export interface CompilerSettings {
  readonly model: string;
  readonly version: CompilerVersion;
  readonly rpm: number;
  readonly concurrency: number;
  /** Gate G4 (Remote Config `double_compile_enabled`): compile every trial twice. Doubles the calls. */
  readonly doubleCompile: boolean;
}

export interface CompileDeps {
  readonly queue: QueuePort;
  readonly registry: RegistryPort;
  readonly model: ModelPort;
  readonly pacer: Pacer;
}

export type Outcome =
  | {
      readonly kind: 'COMPILED';
      readonly nctId: string;
      readonly issues: number;
      readonly hard: number;
      readonly soft: number;
      /** Hard-rule agreement of pass A and pass B, before the gates (display only; G4 decides). */
      readonly agreement?: number;
    }
  | { readonly kind: 'SKIPPED'; readonly nctId: string }
  | { readonly kind: 'FAILED'; readonly nctId: string; readonly code: string };

/** How long every worker waits after a quota error. */
export const QUOTA_PAUSE_MS = 60_000;

export async function compileOne(
  item: LeasedItem,
  deps: CompileDeps,
  settings: CompilerSettings,
): Promise<Outcome> {
  const { nctId } = item;
  const entry = await deps.registry.get(nctId);
  if (entry === undefined || entry.scopeStatus !== 'IN_SCOPE') {
    await deps.queue.drop(nctId);
    return { kind: 'SKIPPED', nctId };
  }

  const fail = async (code: string): Promise<Outcome> => {
    await deps.queue.release(item, code);
    return { kind: 'FAILED', nctId, code };
  };

  /** One paced model call and its deterministic assembly; a string is a failure code. */
  const pass = async (which: CompilePass) => {
    await deps.pacer.acquire();
    let text: string;
    try {
      text = await deps.model.compile(passPrompt(entry.study, settings.version, which));
    } catch (e) {
      const code = e instanceof ModelError ? e.code : 'SDK';
      if (code === 'QUOTA') deps.pacer.pause(QUOTA_PAUSE_MS);
      return code;
    }
    const output = parseCompilerOutput(text);
    if (output === undefined) return 'NOT_JSON';
    return assemble({
      study: entry.study,
      sourceHash: entry.sourceHash,
      compilerVersion: settings.version,
      output,
    });
  };

  // Sequential: when pass A fails, pass B is never paid for.
  const a = await pass('A');
  if (typeof a === 'string') return fail(a);
  // Pass B failing releases the trial for a retry, so no trial skips G4 while it is switched on.
  const b = settings.doubleCompile ? await pass('B') : undefined;
  if (typeof b === 'string') return fail(b);

  await deps.queue.complete({
    nctId,
    sourceHash: entry.sourceHash,
    compilerVersion: settings.version,
    model: settings.model,
    pass: b === undefined ? 'A' : 'AB',
    program: a.program,
    issues: a.issues,
    ...(b === undefined ? {} : { programB: b.program }),
  });
  return {
    kind: 'COMPILED',
    nctId,
    issues: a.issues.length,
    hard: a.program.hard.length,
    soft: a.program.soft.length,
    ...(b === undefined ? {} : { agreement: compareRules(a.program, b.program).agreement }),
  };
}

/**
 * Runs `concurrency` workers until the queue has no free item or the signal aborts. A failure in
 * one trial never stops the run; an unexpected error (Firestore down) stops that worker.
 */
export async function runCompiler(
  deps: CompileDeps,
  settings: CompilerSettings,
  signal: AbortSignal,
  onOutcome: (o: Outcome) => void,
): Promise<void> {
  const worker = async () => {
    while (!signal.aborted) {
      const item = await deps.queue.lease();
      if (item === undefined) return;
      onOutcome(await compileOne(item, deps, settings));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, settings.concurrency) }, worker));
}
