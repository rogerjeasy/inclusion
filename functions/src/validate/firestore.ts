// Firestore side of validateCompiled: reads a candidate and its registry record, writes the
// decision to `trials` and/or `reviewQueue` (architecture §8.3).
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import type { CandidateDoc, Decision, GateSettings, RegistryDoc } from './decide.js';
import { decide, DEFAULT_GATE_SETTINGS } from './decide.js';

export const TRIALS = 'trials';
export const REVIEW_QUEUE = 'reviewQueue';

export function readCandidate(id: string, d: DocumentData | undefined): CandidateDoc | undefined {
  if (d === undefined || typeof d.sourceHash !== 'string' || typeof d.program !== 'object')
    return undefined;
  // A double-compiled candidate (pass "AB") carries pass B for gate G4.
  const second =
    d.pass === 'AB' && typeof d.programB === 'object' && d.programB !== null
      ? { second: d.programB }
      : {};
  return {
    nctId: id,
    sourceHash: d.sourceHash,
    compilerVersion: String(d.compilerVersion ?? ''),
    program: d.program,
    issues: Array.isArray(d.issues) ? d.issues : [],
    ...second,
  };
}

export async function readRegistry(db: Firestore, id: string): Promise<RegistryDoc | undefined> {
  const d = (await db.collection('registry').doc(id).get()).data();
  if (d === undefined || typeof d.sourceHash !== 'string') return undefined;
  if (d.scopeStatus !== 'IN_SCOPE' && d.scopeStatus !== 'WITHDRAWN') return undefined;
  return { study: d.study, sourceHash: d.sourceHash, scopeStatus: d.scopeStatus };
}

export async function applyDecision(
  db: Firestore,
  c: CandidateDoc,
  decision: Decision,
): Promise<void> {
  const trial = db.collection(TRIALS).doc(c.nctId);
  const review = db.collection(REVIEW_QUEUE).doc(c.nctId);
  const batch = db.batch();
  switch (decision.kind) {
    case 'STALE':
      return;
    case 'PUBLISH':
      batch.set(trial, {
        nctId: c.nctId,
        status: 'PUBLISHED',
        sourceHash: c.sourceHash,
        compilerVersion: c.compilerVersion,
        publishedAt: FieldValue.serverTimestamp(),
        program: decision.trial,
      });
      if (decision.audit) {
        batch.set(review, {
          nctId: c.nctId,
          reason: 'AUDIT_SAMPLE',
          status: 'OPEN',
          sourceHash: c.sourceHash,
          compilerVersion: c.compilerVersion,
          failures: [],
          program: decision.trial,
          ...(decision.doubleCompile === undefined
            ? {}
            : { doubleCompile: decision.doubleCompile }),
          createdAt: FieldValue.serverTimestamp(),
        });
      } else {
        // A recompile that now passes closes any earlier review of this trial.
        batch.delete(review);
      }
      break;
    case 'REVIEW':
      // An earlier published version stays live until a reviewer decides on this one.
      batch.set(review, {
        nctId: c.nctId,
        reason: 'GATES',
        status: 'OPEN',
        sourceHash: c.sourceHash,
        compilerVersion: c.compilerVersion,
        failures: decision.failures,
        program: decision.program,
        ...(decision.doubleCompile === undefined ? {} : { doubleCompile: decision.doubleCompile }),
        createdAt: FieldValue.serverTimestamp(),
      });
      break;
  }
  await batch.commit();
}

export async function validateOne(
  db: Firestore,
  c: CandidateDoc,
  settings: GateSettings = DEFAULT_GATE_SETTINGS,
): Promise<Decision> {
  const decision = await decide(c, await readRegistry(db, c.nctId), settings);
  await applyDecision(db, c, decision);
  return decision;
}
