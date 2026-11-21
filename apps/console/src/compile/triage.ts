// Daily Pulse: compile the triage program (triage-program-1) from public guidance, ONLY_IN_CLOUD.
// The operator supplies the public sources (verbatim excerpts of CDC and NCI pages); the model
// proposes rules that cite them; the same gates validateTriage runs (schema, public-domain sources,
// verbatim spans, references, fever floor) run here first, so a candidate that would fail is never
// written. No patient data exists anywhere in this path.
import {
  assembleTriageProgram,
  runTriageGates,
  triageCompilePrompt,
  type TriageCompileBase,
  type TriageGateFailure,
  type TriageProgram1,
} from '@inclusion/trials/triage';
import { ModelError, type ModelPort } from './worker';

export const TRIAGE_COMPILER_VERSION = 'triage-compiler-1';

export interface TriageCandidate {
  readonly revision: number;
  readonly compilerVersion: string;
  readonly model: string;
  readonly program: TriageProgram1;
}

export interface TriageStorePort {
  /** The revision published now (`triagePrograms/current`), or null before the first one. */
  publishedRevision(): Promise<number | null>;
  /** Writes `triageCandidates/r{revision}`; validateTriage then runs the gates again. */
  write(candidate: TriageCandidate): Promise<void>;
}

export type TriageCompileOutcome =
  | { readonly kind: 'WRITTEN'; readonly revision: number; readonly rules: number }
  | { readonly kind: 'REJECTED'; readonly failures: readonly TriageGateFailure[] }
  | { readonly kind: 'FAILED'; readonly code: string };

/**
 * One compile pass. `base` carries the sources and the fixed PRO-CTCAE symptom list (from the
 * program the apps ship); the new revision is one above the published one.
 */
export async function compileTriage(
  deps: { readonly model: ModelPort; readonly store: TriageStorePort },
  base: Omit<TriageCompileBase, 'revision' | 'compilerVersion'>,
  modelName: string,
  shippedRevision: number,
): Promise<TriageCompileOutcome> {
  const published = await deps.store.publishedRevision();
  const revision = Math.max(published ?? 0, shippedRevision) + 1;
  const full: TriageCompileBase = { ...base, revision, compilerVersion: TRIAGE_COMPILER_VERSION };
  let reply: string;
  try {
    reply = await deps.model.compile(triageCompilePrompt(full));
  } catch (e) {
    // The spend cap shows up here as QUOTA: nothing is written and the shipped program stays live.
    return { kind: 'FAILED', code: e instanceof ModelError ? e.code : 'SDK' };
  }
  const program = assembleTriageProgram(reply, full);
  if (program === null) return { kind: 'FAILED', code: 'MALFORMED' };
  const gates = runTriageGates(program);
  if (!gates.pass) return { kind: 'REJECTED', failures: gates.failures };
  const p = program as TriageProgram1;
  await deps.store.write({
    revision,
    compilerVersion: TRIAGE_COMPILER_VERSION,
    model: modelName,
    program: p,
  });
  return { kind: 'WRITTEN', revision, rules: p.rules.length };
}
