// Reviewer decisions (TRI-02, architecture §7.1): pure. A reviewer may accept a trial in the
// review queue as compiled, edit it, or reject it. Accepted and edited programs are re-run
// through the gates against the current registry text; nothing reaches `trials` without them.
import { questionHash, type CriteriaProgram1 } from '@inclusion/trials';
import { publishable, runGates, type GateFailure } from '@inclusion/trials/gates';
import type { RegistryDoc } from '../validate/decide.js';

export type ReviewAction = 'ACCEPT' | 'EDIT' | 'REJECT';

export interface ReviewInput {
  readonly nctId: string;
  readonly action: ReviewAction;
  /** EDIT only: the reviewer's scope, plain summary, rules, questions and burden items. */
  readonly edits?: unknown;
  /** The reviewer checked the warnings (registry age/sex, reading grade) and publishes anyway. */
  readonly overrideWarnings?: boolean;
  readonly note?: string;
}

export interface ReviewItem {
  readonly nctId: string;
  readonly status: string;
  readonly sourceHash: string;
  readonly compilerVersion: string;
  readonly program: CriteriaProgram1;
  /** Gate G4's agreement for this compile, when it was compiled twice. */
  readonly doubleCompileAgreement?: number;
}

export type ReviewOutcome =
  | { readonly kind: 'STALE' }
  | { readonly kind: 'REJECTED' }
  | {
      readonly kind: 'BLOCKED';
      readonly failures: readonly GateFailure[];
      readonly warnings: readonly GateFailure[];
    }
  | { readonly kind: 'NEEDS_OVERRIDE'; readonly warnings: readonly GateFailure[] }
  | {
      readonly kind: 'PUBLISH';
      readonly trial: CriteriaProgram1;
      readonly warnings: readonly GateFailure[];
    };

/** Gate results a human may publish over, having checked them; everything else blocks. */
export function isWarning(f: GateFailure): boolean {
  return f.gate === 'G2' || (f.gate === 'G5' && f.code === 'READING_GRADE');
}

/** The fields a reviewer may change. Identity, versions, phase, title and sites never come from the client. */
const EDITABLE = ['scope', 'plainSummary', 'hard', 'soft', 'burden'] as const;

export class ReviewInputError extends Error {
  constructor(readonly code: 'BAD_EDITS') {
    super(code);
  }
}

export async function applyEdits(
  base: CriteriaProgram1,
  edits: unknown,
): Promise<CriteriaProgram1> {
  if (typeof edits !== 'object' || edits === null || Array.isArray(edits))
    throw new ReviewInputError('BAD_EDITS');
  const e = edits as Record<string, unknown>;
  if (Object.keys(e).some((k) => !(EDITABLE as readonly string[]).includes(k)))
    throw new ReviewInputError('BAD_EDITS');
  const merged: Record<string, unknown> = { ...base };
  for (const k of EDITABLE) if (k in e) merged[k] = e[k];
  // qhash is derived, never trusted from the client.
  if (Array.isArray(merged.soft)) {
    merged.soft = await Promise.all(
      merged.soft.map(async (q: unknown) => {
        if (typeof q !== 'object' || q === null) return q;
        const question = (q as { question?: unknown }).question;
        return typeof question === 'string' ? { ...q, qhash: await questionHash(question) } : q;
      }),
    );
  }
  return merged as unknown as CriteriaProgram1;
}

export async function decideReview(
  input: ReviewInput,
  item: ReviewItem,
  registry: RegistryDoc | undefined,
  today: string,
): Promise<ReviewOutcome> {
  if (
    registry === undefined ||
    registry.scopeStatus !== 'IN_SCOPE' ||
    registry.sourceHash !== item.sourceHash
  ) {
    return { kind: 'STALE' };
  }
  if (input.action === 'REJECT') return { kind: 'REJECTED' };

  const program =
    input.action === 'EDIT' ? await applyEdits(item.program, input.edits) : item.program;
  const gates = runGates({ program, issues: [], study: registry.study });
  const failures = gates.failures.filter((f) => !isWarning(f));
  const warnings = gates.failures.filter(isWarning);
  if (failures.length > 0) return { kind: 'BLOCKED', failures, warnings };
  if (warnings.length > 0 && input.overrideWarnings !== true)
    return { kind: 'NEEDS_OVERRIDE', warnings };
  // The agreement describes the model's two readings: it ships with an accepted program, not with
  // one the reviewer rewrote.
  const agreement =
    input.action === 'ACCEPT' && item.doubleCompileAgreement !== undefined
      ? { doubleCompileAgreement: item.doubleCompileAgreement }
      : {};
  return {
    kind: 'PUBLISH',
    trial: publishable(gates.program, registry.study, {
      status: 'REVIEWED',
      reviewedAt: today,
      ...agreement,
    }),
    warnings,
  };
}
