// What validateCompiled does with one candidate (architecture §7.1): discard it if the registry
// moved on, publish it if every gate passes (sampling some for human audit), or send it to review.
import type { CompileIssue, CriteriaProgram1, RegistryStudy } from '@inclusion/trials';
import {
  auditSampleRate,
  DEFAULT_DOUBLE_COMPILE_THRESHOLD,
  DOUBLE_PASS_REVIEW_SAMPLE_RATE,
  inReviewSample,
  publishable,
  runGates,
  type DoubleCompile,
  type GateFailure,
} from '@inclusion/trials/gates';

export interface CandidateDoc {
  readonly nctId: string;
  readonly sourceHash: string;
  readonly compilerVersion: string;
  readonly program: CriteriaProgram1;
  readonly issues: readonly CompileIssue[];
  /** Pass B (reworded prompt) of the same record, for gate G4. Absent for a single pass. */
  readonly second?: CriteriaProgram1;
}

export interface RegistryDoc {
  readonly study: RegistryStudy;
  readonly sourceHash: string;
  readonly scopeStatus: 'IN_SCOPE' | 'WITHDRAWN';
}

export type StaleReason = 'NO_REGISTRY' | 'WITHDRAWN' | 'SOURCE_CHANGED';

export type Decision =
  | { readonly kind: 'STALE'; readonly reason: StaleReason }
  | {
      readonly kind: 'PUBLISH';
      readonly trial: CriteriaProgram1;
      readonly audit: boolean;
      readonly doubleCompile?: DoubleCompile;
    }
  | {
      readonly kind: 'REVIEW';
      readonly failures: readonly GateFailure[];
      readonly program: CriteriaProgram1;
      readonly doubleCompile?: DoubleCompile;
    };

/** The Remote Config values the gates use (functions/src/config.ts). */
export interface GateSettings {
  readonly doubleCompileThreshold: number;
  readonly reviewSampleRate: number;
}

export const DEFAULT_GATE_SETTINGS: GateSettings = {
  doubleCompileThreshold: DEFAULT_DOUBLE_COMPILE_THRESHOLD,
  reviewSampleRate: DOUBLE_PASS_REVIEW_SAMPLE_RATE,
};

export async function decide(
  candidate: CandidateDoc,
  registry: RegistryDoc | undefined,
  settings: GateSettings = DEFAULT_GATE_SETTINGS,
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
    ...(candidate.second === undefined ? {} : { second: candidate.second }),
    threshold: settings.doubleCompileThreshold,
  });
  const dc = gates.doubleCompile;
  const g4 = dc === undefined ? {} : { doubleCompile: dc };
  if (!gates.pass) {
    return { kind: 'REVIEW', failures: gates.failures, program: gates.program, ...g4 };
  }
  const rate = auditSampleRate(dc !== undefined, settings.reviewSampleRate);
  const audit = await inReviewSample(candidate.nctId, candidate.sourceHash, rate);
  return {
    kind: 'PUBLISH',
    // OPS-01: the review status ships in the bundle. A trial in the audit sample is live but a
    // reviewer has yet to check it, and the apps say so; it becomes REVIEWED once accepted.
    trial: publishable(gates.program, registry.study, {
      status: audit ? 'NEEDS_REVIEW' : 'AUTO_ACCEPTED',
      ...(dc === undefined ? {} : { doubleCompileAgreement: dc.agreement }),
    }),
    audit,
    ...g4,
  };
}
