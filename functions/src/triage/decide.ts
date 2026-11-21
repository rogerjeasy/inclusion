// What validateTriage does with one Daily Pulse triage candidate: publish it if every gate passes
// (schema, public-domain sources, verbatim spans, references, the fever floor) and it is newer than
// the program already published; otherwise send it to review or drop it as stale. Deterministic,
// no AI (ADR-01): the model only proposed the rules, in the console.
import {
  runTriageGates,
  type TriageGateFailure,
  type TriageProgram1,
} from '@inclusion/trials/triage';

export interface TriageCandidateDoc {
  readonly id: string;
  readonly revision: number;
  readonly compilerVersion: string;
  readonly program: unknown;
}

export type TriageDecision =
  | { readonly kind: 'PUBLISH'; readonly program: TriageProgram1 }
  | { readonly kind: 'REVIEW'; readonly failures: readonly TriageGateFailure[] }
  | { readonly kind: 'STALE'; readonly published: number };

export function readTriageCandidate(
  id: string,
  d: Record<string, unknown> | undefined,
): TriageCandidateDoc | undefined {
  if (d === undefined || typeof d.revision !== 'number' || typeof d.program !== 'object')
    return undefined;
  return {
    id,
    revision: d.revision,
    compilerVersion: String(d.compilerVersion ?? ''),
    program: d.program,
  };
}

export function decideTriage(
  c: TriageCandidateDoc,
  publishedRevision: number | null,
): TriageDecision {
  if (publishedRevision !== null && c.revision <= publishedRevision)
    return { kind: 'STALE', published: publishedRevision };
  const gates = runTriageGates(c.program);
  if (!gates.pass) return { kind: 'REVIEW', failures: gates.failures };
  const p = c.program as TriageProgram1;
  if (p.revision !== c.revision)
    return { kind: 'REVIEW', failures: [{ gate: 'T1', code: 'REVISION_MISMATCH' }] };
  return { kind: 'PUBLISH', program: p };
}
