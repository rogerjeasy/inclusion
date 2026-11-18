// Review queue types for the console (mirrors functions/src/review). No Firebase here.
import type { CriteriaProgram1 } from '@inclusion/trials';

export interface GateFinding {
  readonly gate: string;
  readonly code: string;
  readonly detail?: string;
}

export interface ReviewSummary {
  readonly nctId: string;
  readonly title: string;
  readonly reason: 'GATES' | 'AUDIT_SAMPLE';
  readonly failures: readonly GateFinding[];
  readonly createdAt: number;
}

/** Gate G4: how far the two compile passes agreed, and the hard rules only one of them found. */
export interface DoubleCompileFinding {
  readonly agreement: number;
  readonly threshold: number;
  /** IDs of rules in the program under review that pass B did not produce. */
  readonly onlyA: readonly string[];
  /** Rules pass B produced that the program under review lacks (labels). */
  readonly onlyB: readonly string[];
}

export interface ReviewDetail {
  readonly nctId: string;
  readonly reason: 'GATES' | 'AUDIT_SAMPLE';
  readonly failures: readonly GateFinding[];
  readonly program: CriteriaProgram1;
  /** The text every span must be copied from. */
  readonly registryText: string;
  readonly doubleCompile?: DoubleCompileFinding;
}

export interface ReviewDecision {
  readonly nctId: string;
  readonly action: 'ACCEPT' | 'EDIT' | 'REJECT';
  readonly edits?: unknown;
  readonly overrideWarnings?: boolean;
  readonly note?: string;
}

export interface ReviewResult {
  readonly outcome: 'PUBLISH' | 'REJECTED' | 'STALE' | 'BLOCKED' | 'NEEDS_OVERRIDE';
  readonly failures: readonly GateFinding[];
  readonly warnings: readonly GateFinding[];
}

export interface ReviewPort {
  listOpen(): Promise<readonly ReviewSummary[]>;
  get(nctId: string): Promise<ReviewDetail | undefined>;
  decide(input: ReviewDecision): Promise<ReviewResult>;
}
