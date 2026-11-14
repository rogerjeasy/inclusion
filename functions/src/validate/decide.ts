// What validateCompiled does with one candidate (architecture §7.1): discard it if the registry
// moved on, publish it if every gate passes (sampling some for human audit), or send it to review.
import type { CompileIssue, CriteriaProgram1, RegistryStudy } from '@inclusion/trials';
import {
  inReviewSample,
  publishable,
  runGates,
  SINGLE_PASS_REVIEW_SAMPLE_RATE,
  type GateFailure,
} from '@inclusion/trials/gates';

export interface CandidateDoc {
  readonly nctId: string;
  readonly sourceHash: string;
  readonly compilerVersion: string;
  readonly program: CriteriaProgram1;
  readonly issues: readonly CompileIssue[];
}

export interface RegistryDoc {
  readonly study: RegistryStudy;
  readonly sourceHash: string;
  readonly scopeStatus: 'IN_SCOPE' | 'WITHDRAWN';
}

export type StaleReason = 'NO_REGISTRY' | 'WITHDRAWN' | 'SOURCE_CHANGED';

export type Decision =
  | { readonly kind: 'STALE'; readonly reason: StaleReason }
  | { readonly kind: 'PUBLISH'; readonly trial: CriteriaProgram1; readonly audit: boolean }
  | {
      readonly kind: 'REVIEW';
      readonly failures: readonly GateFailure[];
      readonly program: CriteriaProgram1;
    };

export async function decide(
  candidate: CandidateDoc,
  registry: RegistryDoc | undefined,
  sampleRate: number = SINGLE_PASS_REVIEW_SAMPLE_RATE,
): Promise<Decision> {
  if (registry === undefined) return { kind: 'STALE', reason: 'NO_REGISTRY' };
  if (registry.scopeStatus !== 'IN_SCOPE') return { kind: 'STALE', reason: 'WITHDRAWN' };
  // The registry changed while this pass was compiling; ingestion has queued the new text.
  if (registry.sourceHash !== candidate.sourceHash)
    return { kind: 'STALE', reason: 'SOURCE_CHANGED' };

  const gates = runGates({
    program: candidate.program,
    issues: candidate.issues,
    study: registry.study,
  });
  if (!gates.pass) {
    return { kind: 'REVIEW', failures: gates.failures, program: gates.program };
  }
  return {
    kind: 'PUBLISH',
    trial: publishable(gates.program, registry.study, { status: 'AUTO_ACCEPTED' }),
    audit: await inReviewSample(candidate.nctId, candidate.sourceHash, sampleRate),
  };
}
