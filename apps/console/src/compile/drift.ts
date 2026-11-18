// The drift recompile loop (OPS-07, ADR-01): for each probe the server queued today, recompile the
// trial's unchanged registry record with the SAME prompt version through AI Logic
// (ONLY_IN_CLOUD), and write the result for checkDrift to compare. The server caps the probes
// and the rules accept one recompile per probe; this loop caps its own calls too.
import {
  assemble,
  COMPILER_VERSIONS,
  parseCompilerOutput,
  passPrompt,
  type CompilerVersion,
  type CriteriaProgram1,
} from '@inclusion/trials';
import type { Pacer } from './pacer';
import { ModelError, QUOTA_PAUSE_MS, type ModelPort, type RegistryPort } from './worker';

/** Never more model calls per run than this, whatever the server queued. */
export const DRIFT_CALL_CAP = 20;

export interface DriftProbe {
  readonly nctId: string;
  readonly day: string;
  readonly sourceHash: string;
  readonly compilerVersion: string;
}

/** One recompile, as written to `driftCandidates/{nctId}`. */
export interface DriftCandidate extends DriftProbe {
  readonly model: string;
  readonly program: CriteriaProgram1;
}

export interface DriftQueuePort {
  /** Today's probes. */
  probes(): Promise<readonly DriftProbe[]>;
  complete(candidate: DriftCandidate): Promise<void>;
}

export type DriftOutcome =
  | { readonly kind: 'RECOMPILED'; readonly nctId: string }
  | { readonly kind: 'SKIPPED'; readonly nctId: string }
  | { readonly kind: 'FAILED'; readonly nctId: string; readonly code: string };

export interface DriftDeps {
  readonly drift: DriftQueuePort;
  readonly registry: RegistryPort;
  readonly model: ModelPort;
  readonly pacer: Pacer;
}

const isVersion = (v: string): v is CompilerVersion =>
  (COMPILER_VERSIONS as readonly string[]).includes(v);

export async function recompileProbe(
  probe: DriftProbe,
  deps: DriftDeps,
  model: string,
): Promise<DriftOutcome> {
  const { nctId } = probe;
  const entry = await deps.registry.get(nctId);
  // A changed record says nothing about the model: checkDrift would discard it anyway.
  if (
    entry === undefined ||
    entry.scopeStatus !== 'IN_SCOPE' ||
    entry.sourceHash !== probe.sourceHash ||
    !isVersion(probe.compilerVersion)
  ) {
    return { kind: 'SKIPPED', nctId };
  }
  await deps.pacer.acquire();
  let text: string;
  try {
    text = await deps.model.compile(passPrompt(entry.study, probe.compilerVersion, 'A'));
  } catch (e) {
    const code = e instanceof ModelError ? e.code : 'SDK';
    if (code === 'QUOTA') deps.pacer.pause(QUOTA_PAUSE_MS);
    return { kind: 'FAILED', nctId, code };
  }
  const output = parseCompilerOutput(text);
  if (output === undefined) return { kind: 'FAILED', nctId, code: 'NOT_JSON' };
  const { program } = await assemble({
    study: entry.study,
    sourceHash: entry.sourceHash,
    compilerVersion: probe.compilerVersion,
    output,
  });
  await deps.drift.complete({ ...probe, model, program });
  return { kind: 'RECOMPILED', nctId };
}

/** Recompiles today's probes one at a time, at most DRIFT_CALL_CAP, until done or aborted. */
export async function runDrift(
  deps: DriftDeps,
  model: string,
  signal: AbortSignal,
  onOutcome: (o: DriftOutcome) => void,
): Promise<void> {
  const probes = (await deps.drift.probes()).slice(0, DRIFT_CALL_CAP);
  for (const probe of probes) {
    if (signal.aborted) return;
    const o = await recompileProbe(probe, deps, model);
    onOutcome(o);
    if (o.kind === 'FAILED' && o.code === 'QUOTA') return; // credits or quota exhausted: stop
  }
}
