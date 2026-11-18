// Review queue access for the console: read open items (staff rules), and send decisions through
// the reviewDecision callable; the console never writes `trials` or `reviewQueue` itself.
import type { FirebaseApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { registryText, type CriteriaProgram1, type RegistryStudy } from '@inclusion/trials';
import type {
  DoubleCompileFinding,
  GateFinding,
  ReviewDecision,
  ReviewDetail,
  ReviewPort,
  ReviewResult,
  ReviewSummary,
} from '../review/types';

const OPEN_LIMIT = 200;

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
      return snap.docs
        .map((d) => {
          const data = d.data();
          const program = data.program as Partial<CriteriaProgram1> | undefined;
          return {
            nctId: d.id,
            title: typeof program?.title === 'string' ? program.title : d.id,
            reason: data.reason === 'AUDIT_SAMPLE' ? ('AUDIT_SAMPLE' as const) : ('GATES' as const),
            failures: findings(data.failures),
            createdAt:
              typeof data.createdAt?.toMillis === 'function'
                ? (data.createdAt.toMillis() as number)
                : 0,
          };
        })
        .sort((a, b) =>
          a.reason === b.reason ? a.createdAt - b.createdAt : a.reason === 'GATES' ? -1 : 1,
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
        reason: d.reason === 'AUDIT_SAMPLE' ? 'AUDIT_SAMPLE' : 'GATES',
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
