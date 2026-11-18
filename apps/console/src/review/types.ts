// Review queue types for the console (mirrors functions/src/review). No Firebase here.
import type { CriteriaProgram1 } from '@inclusion/trials';

export interface GateFinding {
  readonly gate: string;
  readonly code: string;
  readonly detail?: string;
}

/** Why a trial is in the review queue. */
export type ReviewReason = 'GATES' | 'AUDIT_SAMPLE' | 'PROBLEM_REPORT';

export interface ReviewSummary {
  readonly nctId: string;
  readonly title: string;
  readonly reason: ReviewReason;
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
  readonly reason: ReviewReason;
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

// ---------- Report a problem (OPS-02) ----------

export type ReportCategory = 'RULE' | 'SITE' | 'OTHER';
export type ReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';

export interface ProblemReportSummary {
  readonly id: string;
  readonly nctId: string;
  readonly category: ReportCategory;
  readonly comment?: string;
  readonly createdAt: number;
  readonly status: ReportStatus;
}

export interface ProblemReportDetail extends ProblemReportSummary {
  /** The trial as patients have it now; undefined when it is not published. */
  readonly program?: CriteriaProgram1;
  readonly registryText: string;
}

export type ReportAction = 'REVIEW' | 'RESOLVE' | 'DISMISS';

export interface ReportsPort {
  /** Reports still waiting for a decision, and those whose trial is being reviewed. */
  listOpen(): Promise<readonly ProblemReportSummary[]>;
  get(id: string): Promise<ProblemReportDetail | undefined>;
  decide(input: { id: string; action: ReportAction; note?: string }): Promise<void>;
}
