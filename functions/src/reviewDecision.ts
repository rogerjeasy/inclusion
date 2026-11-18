// The reviewer callable: the only way a human decision reaches `trials` (rules deny client writes).
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin.js';
import {
  decideReview,
  ReviewInputError,
  type ReviewAction,
  type ReviewInput,
  type ReviewItem,
} from './review/decide.js';
import { PROBLEM_REPORTS } from './reports/decide.js';
import { readRegistry, REVIEW_QUEUE, TRIALS } from './validate/firestore.js';

const ACTIONS: readonly ReviewAction[] = ['ACCEPT', 'EDIT', 'REJECT'];
const NCT = /^NCT[0-9]{8}$/;

function parseInput(data: unknown): ReviewInput {
  const d = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  if (typeof d.nctId !== 'string' || !NCT.test(d.nctId))
    throw new HttpsError('invalid-argument', 'Bad trial ID.');
  if (!ACTIONS.includes(d.action as ReviewAction))
    throw new HttpsError('invalid-argument', 'Bad action.');
  if (d.note !== undefined && (typeof d.note !== 'string' || d.note.length > 500)) {
    throw new HttpsError('invalid-argument', 'Notes are at most 500 characters.');
  }
  return {
    nctId: d.nctId,
    action: d.action as ReviewAction,
    ...(d.action === 'EDIT' ? { edits: d.edits } : {}),
    ...(d.overrideWarnings === true ? { overrideWarnings: true } : {}),
    ...(typeof d.note === 'string' ? { note: d.note } : {}),
  };
}

export const reviewDecision = onCall({ enforceAppCheck: true, memory: '512MiB' }, async (req) => {
  const token = req.auth?.token;
  if (token?.reviewer !== true && token?.admin !== true) {
    throw new HttpsError('permission-denied', 'Reviewers only.');
  }
  const reviewer = req.auth?.uid ?? '';
  const input = parseInput(req.data);
  const database = db();
  const itemRef = database.collection(REVIEW_QUEUE).doc(input.nctId);
  const snap = await itemRef.get();
  const d = snap.data();
  if (d === undefined || d.status !== 'OPEN' || typeof d.sourceHash !== 'string') {
    throw new HttpsError('failed-precondition', 'This trial is no longer waiting for review.');
  }
  const agreement = d.doubleCompile?.agreement;
  const item: ReviewItem = {
    nctId: input.nctId,
    status: d.status,
    sourceHash: d.sourceHash,
    compilerVersion: String(d.compilerVersion ?? ''),
    program: d.program,
    ...(typeof agreement === 'number' && agreement >= 0 && agreement <= 1
      ? { doubleCompileAgreement: agreement }
      : {}),
  };

  let outcome;
  try {
    outcome = await decideReview(
      input,
      item,
      await readRegistry(database, input.nctId),
      new Date().toISOString().slice(0, 10),
    );
  } catch (e) {
    if (e instanceof ReviewInputError)
      throw new HttpsError('invalid-argument', 'The edits are not in the expected shape.');
    throw e;
  }

  const closed = {
    status: 'CLOSED',
    reviewedBy: reviewer,
    reviewedAt: FieldValue.serverTimestamp(),
    ...(input.note === undefined ? {} : { note: input.note }),
  };
  const trialRef = database.collection(TRIALS).doc(input.nctId);
  const batch = database.batch();
  switch (outcome.kind) {
    case 'STALE':
      batch.update(itemRef, { ...closed, decision: 'STALE' });
      break;
    case 'REJECTED': {
      batch.update(itemRef, { ...closed, decision: 'REJECTED' });
      // Out of every future bundle until it is compiled again and accepted.
      const trial = await trialRef.get();
      if (trial.exists)
        batch.update(trialRef, { status: 'REJECTED', rejectedAt: FieldValue.serverTimestamp() });
      break;
    }
    case 'PUBLISH':
      batch.set(trialRef, {
        nctId: input.nctId,
        status: 'PUBLISHED',
        sourceHash: item.sourceHash,
        compilerVersion: item.compilerVersion,
        publishedAt: FieldValue.serverTimestamp(),
        reviewedBy: reviewer,
        program: outcome.trial,
      });
      batch.update(itemRef, {
        ...closed,
        decision: input.action === 'EDIT' ? 'EDITED' : 'ACCEPTED',
        overriddenWarnings: outcome.warnings.map((w) => `${w.gate}:${w.code}`),
      });
      break;
    case 'BLOCKED':
    case 'NEEDS_OVERRIDE':
      // Nothing is written: the reviewer fixes the edit or confirms the warnings.
      break;
  }
  await batch.commit();

  // OPS-02: a decision on the trial closes the problem reports that sent it to review.
  if (outcome.kind === 'PUBLISH' || outcome.kind === 'REJECTED' || outcome.kind === 'STALE') {
    const reports = await database
      .collection(PROBLEM_REPORTS)
      .where('nctId', '==', input.nctId)
      .where('status', '==', 'IN_REVIEW')
      .get();
    if (!reports.empty) {
      const close = database.batch();
      for (const r of reports.docs) {
        close.update(r.ref, {
          status: 'RESOLVED',
          resolvedByReview: outcome.kind,
          resolvedAt: FieldValue.serverTimestamp(),
        });
      }
      await close.commit();
    }
  }
  logger.info('review_decision', {
    nctId: input.nctId,
    action: input.action,
    outcome: outcome.kind,
  });

  return {
    outcome: outcome.kind,
    failures: outcome.kind === 'BLOCKED' ? outcome.failures : [],
    warnings: 'warnings' in outcome ? outcome.warnings : [],
  };
});
