// Firestore side of validateTriage. The published program lives at `triagePrograms/current`
// (status CURRENT: the one the bundle ships, read by the TRIAGE_QUERY named query) with a copy of
// every revision at `triagePrograms/r{n}`. A failed candidate opens `triageReview/r{n}`.
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { decideTriage, type TriageCandidateDoc, type TriageDecision } from './decide.js';

export const TRIAGE_PROGRAMS = 'triagePrograms';
export const TRIAGE_CURRENT = 'current';
export const TRIAGE_REVIEW = 'triageReview';

export async function publishedTriageRevision(db: Firestore): Promise<number | null> {
  const d = (await db.collection(TRIAGE_PROGRAMS).doc(TRIAGE_CURRENT).get()).data();
  return typeof d?.revision === 'number' ? d.revision : null;
}

export async function validateTriageOne(
  db: Firestore,
  c: TriageCandidateDoc,
): Promise<TriageDecision> {
  const decision = decideTriage(c, await publishedTriageRevision(db));
  const programs = db.collection(TRIAGE_PROGRAMS);
  const batch = db.batch();
  switch (decision.kind) {
    case 'STALE':
      return decision;
    case 'PUBLISH': {
      const doc = {
        revision: c.revision,
        compilerVersion: c.compilerVersion,
        program: decision.program,
        publishedAt: FieldValue.serverTimestamp(),
      };
      batch.set(programs.doc(`r${c.revision}`), { ...doc, status: 'PUBLISHED' });
      batch.set(programs.doc(TRIAGE_CURRENT), { ...doc, status: 'CURRENT' });
      batch.delete(db.collection(TRIAGE_REVIEW).doc(c.id));
      break;
    }
    case 'REVIEW':
      // The published program stays live until a reviewer fixes this revision.
      batch.set(db.collection(TRIAGE_REVIEW).doc(c.id), {
        revision: c.revision,
        status: 'OPEN',
        failures: decision.failures,
        createdAt: FieldValue.serverTimestamp(),
      });
      break;
  }
  await batch.commit();
  return decision;
}
