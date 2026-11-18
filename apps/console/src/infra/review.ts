// Review queue access for the console: read open items (staff rules), and send decisions through
// the reviewDecision callable; the console never writes `trials` or `reviewQueue` itself.
import type { FirebaseApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { registryText, type CriteriaProgram1, type RegistryStudy } from '@inclusion/trials';
import type {
  DoubleCompileFinding,
  GateFinding,
  ProblemReportDetail,
  ProblemReportSummary,
  ReportsPort,
  ReportStatus,
  ReviewDecision,
  ReviewDetail,
  ReviewPort,
  ReviewReason,
  ReviewResult,
  ReviewSummary,
} from '../review/types';

const OPEN_LIMIT = 200;

const reasonOf = (v: unknown): ReviewReason =>
  v === 'AUDIT_SAMPLE' || v === 'PROBLEM_REPORT' ? v : 'GATES';
const millis = (v: unknown): number =>
  typeof (v as { toMillis?: unknown } | undefined)?.toMillis === 'function'
    ? (v as { toMillis(): number }).toMillis()
    : 0;

function findings(v: unknown): GateFinding[] {
  return Array.isArray(v)
    ? v.flatMap((f) =>
        typeof f === 'object' &&
        f !== null &&
        typeof f.gate === 'string' &&
        typeof f.code === 'string'
          ? [
              {
                gate: f.gate,
                code: f.code,
                ...(typeof f.detail === 'string' ? { detail: f.detail } : {}),
              },
            ]
          : [],
      )
    : [];
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : [];

/** Gate G4's stored finding, or undefined for a single-pass compile. */
export function doubleCompileOf(v: unknown): DoubleCompileFinding | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const d = v as Record<string, unknown>;
  if (typeof d.agreement !== 'number' || typeof d.threshold !== 'number') return undefined;
  return {
    agreement: d.agreement,
    threshold: d.threshold,
    onlyA: strings(d.onlyA),
    onlyB: strings(d.onlyB),
  };
}

export function firestoreReview(db: Firestore, app: FirebaseApp): ReviewPort {
  const call = httpsCallable<ReviewDecision, ReviewResult>(getFunctions(app), 'reviewDecision', {
    timeout: 120_000,
  });
  return {
    async listOpen(): Promise<ReviewSummary[]> {
      // One equality filter, no composite index; sorted here.
      const snap = await getDocs(
        query(collection(db, 'reviewQueue'), where('status', '==', 'OPEN'), limit(OPEN_LIMIT)),
      );
      return (
        snap.docs
          .map((d) => {
            const data = d.data();
            const program = data.program as Partial<CriteriaProgram1> | undefined;
            return {
              nctId: d.id,
              title: typeof program?.title === 'string' ? program.title : d.id,
              reason: reasonOf(data.reason),
              failures: findings(data.failures),
              createdAt: millis(data.createdAt),
            };
          })
          // Gate failures first (nothing is live yet), then reports and audits (already live).
          .sort((a, b) =>
            a.reason === b.reason ? a.createdAt - b.createdAt : a.reason === 'GATES' ? -1 : 1,
          )
      );
    },

    async get(nctId: string): Promise<ReviewDetail | undefined> {
      const [item, reg] = await Promise.all([
        getDoc(doc(db, 'reviewQueue', nctId)),
        getDoc(doc(db, 'registry', nctId)),
      ]);
      const d = item.data();
      if (d === undefined || d.status !== 'OPEN') return undefined;
      const study = reg.data()?.study as RegistryStudy | undefined;
      const doubleCompile = doubleCompileOf(d.doubleCompile);
      return {
        nctId,
        reason: reasonOf(d.reason),
        failures: findings(d.failures),
        program: d.program as CriteriaProgram1,
        registryText: study === undefined ? '' : registryText(study),
        ...(doubleCompile === undefined ? {} : { doubleCompile }),
      };
    },

    async decide(input: ReviewDecision): Promise<ReviewResult> {
      return (await call(input)).data;
    },
  };
}

const CATEGORIES = ['RULE', 'SITE', 'OTHER'] as const;
const STATUSES: readonly ReportStatus[] = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'];

/** One stored report, read defensively (anyone can file one; the rules check the shape). */
export function reportOf(id: string, d: Record<string, unknown>): ProblemReportSummary | undefined {
  if (typeof d.nctId !== 'string') return undefined;
  const category = CATEGORIES.find((c) => c === d.category) ?? 'OTHER';
  const status = STATUSES.find((s) => s === d.status) ?? 'OPEN';
  return {
    id,
    nctId: d.nctId,
    category,
    ...(typeof d.comment === 'string' && d.comment !== '' ? { comment: d.comment } : {}),
    createdAt: millis(d.createdAt),
    status,
  };
}

/** Problem reports (OPS-02): staff read them; decisions go through the problemReportDecision callable. */
export function firestoreReports(db: Firestore, app: FirebaseApp): ReportsPort {
  const call = httpsCallable<{ id: string; action: string; note?: string }, unknown>(
    getFunctions(app),
    'problemReportDecision',
    { timeout: 60_000 },
  );
  return {
    async listOpen() {
      const snap = await getDocs(
        query(collection(db, 'problemReports'), orderBy('createdAt', 'desc'), limit(OPEN_LIMIT)),
      );
      return snap.docs
        .map((d) => reportOf(d.id, d.data()))
        .filter(
          (r): r is ProblemReportSummary =>
            r !== undefined && (r.status === 'OPEN' || r.status === 'IN_REVIEW'),
        );
    },

    async get(id): Promise<ProblemReportDetail | undefined> {
      const snap = await getDoc(doc(db, 'problemReports', id));
      const data = snap.data();
      const report = data === undefined ? undefined : reportOf(id, data);
      if (report === undefined) return undefined;
      const [trial, reg] = await Promise.all([
        getDoc(doc(db, 'trials', report.nctId)),
        getDoc(doc(db, 'registry', report.nctId)),
      ]);
      const t = trial.data();
      const study = reg.data()?.study as RegistryStudy | undefined;
      return {
        ...report,
        ...(t?.status === 'PUBLISHED' && typeof t.program === 'object'
          ? { program: t.program as CriteriaProgram1 }
          : {}),
        registryText: study === undefined ? '' : registryText(study),
      };
    },

    async decide(input) {
      await call(input);
    },
  };
}
