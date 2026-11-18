// The reviewer callable for problem reports (OPS-02). Clients can only create a report (rules); a
// decision on one goes through here, like every other write to the review pipeline.
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin.js';
import { checkReportInput, planReport, PROBLEM_REPORTS } from './reports/decide.js';
import { REVIEW_QUEUE, TRIALS } from './validate/firestore.js';

export const problemReportDecision = onCall(
  { enforceAppCheck: true, memory: '256MiB' },
  async (req) => {
    const token = req.auth?.token;
    if (token?.reviewer !== true && token?.admin !== true) {
      throw new HttpsError('permission-denied', 'Reviewers only.');
    }
    const reviewer = req.auth?.uid ?? '';
    const check = checkReportInput(req.data);
    if (!check.ok) throw new HttpsError('invalid-argument', 'Bad decision.');
    const { id, action, note } = check.input;
    const database = db();
    const reportRef = database.collection(PROBLEM_REPORTS).doc(id);

    const outcome = await database.runTransaction(async (tx) => {
      const report = (await tx.get(reportRef)).data();
      const nctId = typeof report?.nctId === 'string' ? report.nctId : undefined;
      const trialRef = nctId === undefined ? undefined : database.collection(TRIALS).doc(nctId);
      const itemRef =
        nctId === undefined ? undefined : database.collection(REVIEW_QUEUE).doc(nctId);
      const trial = trialRef === undefined ? undefined : (await tx.get(trialRef)).data();
      const item = itemRef === undefined ? undefined : (await tx.get(itemRef)).data();
      const plan = planReport(action, report, trial, item?.status === 'OPEN');
      const decided = {
        decidedBy: reviewer,
        decidedAt: FieldValue.serverTimestamp(),
        ...(note === undefined ? {} : { note }),
      };
      switch (plan.kind) {
        case 'GONE':
        case 'NOT_PUBLISHED':
          return plan.kind;
        case 'CLOSE':
          tx.update(reportRef, { status: plan.status, ...decided });
          return plan.status;
        case 'REVIEW': {
          if (trialRef === undefined || itemRef === undefined || trial === undefined) return 'GONE';
          if (plan.createItem) {
            tx.set(itemRef, {
              nctId,
              reason: 'PROBLEM_REPORT',
              status: 'OPEN',
              sourceHash: trial.sourceHash,
              compilerVersion: String(trial.compilerVersion ?? ''),
              failures: [],
              program: trial.program,
              reportId: id,
              createdAt: FieldValue.serverTimestamp(),
            });
          }
          // OPS-01: the apps show that a reviewer is checking this trial until a decision.
          tx.update(trialRef, { 'program.review.status': 'NEEDS_REVIEW' });
          tx.update(reportRef, { status: 'IN_REVIEW', ...decided });
          return 'IN_REVIEW';
        }
      }
    });
    if (outcome === 'GONE') {
      throw new HttpsError('failed-precondition', 'This report is no longer open.');
    }
    if (outcome === 'NOT_PUBLISHED') {
      throw new HttpsError('failed-precondition', 'This trial is not published.');
    }
    logger.info('problem_report_decision', { action, outcome });
    return { outcome };
  },
);
