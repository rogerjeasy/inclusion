// The Criteria Pressure Map callable (ECO-02). Accepts one randomized category from a signed-in,
// non-anonymous person's device (App Check enforced, single-use token) and adds it to the public
// totals, at most once per sender per interval. Stored: the totals, and for each sender only a
// hashed key and the day of their last report (never the category). Nothing is logged.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { PRESSURE_METHOD } from '@inclusion/schema/pressure';
import { db } from './admin.js';
import {
  checkReport,
  mayReport,
  PRESSURE_COLLECTION,
  PRESSURE_SENDERS,
  senderKey,
  totalsUpdate,
} from './pressure/report.js';

export const pressureReport = onCall(
  { enforceAppCheck: true, consumeAppCheckToken: true, memory: '256MiB', maxInstances: 5 },
  async (req) => {
    const auth = req.auth;
    // Demo sessions are anonymous and synthetic: they never count.
    if (!auth || auth.token.firebase?.sign_in_provider === 'anonymous') {
      throw new HttpsError('permission-denied', 'Sign in to share.');
    }
    const check = checkReport(req.data);
    if (!check.ok) throw new HttpsError('invalid-argument', 'Bad report.');
    const database = db();
    const now = new Date();
    const sender = database.collection(PRESSURE_SENDERS).doc(senderKey(auth.uid));
    const totals = database.collection(PRESSURE_COLLECTION).doc(PRESSURE_METHOD);
    await database.runTransaction(async (tx) => {
      const last = (await tx.get(sender)).get('lastOn');
      if (!mayReport(last, now)) {
        throw new HttpsError('resource-exhausted', 'Already shared recently.');
      }
      tx.set(sender, { lastOn: now.toISOString().slice(0, 10) });
      tx.set(
        totals,
        totalsUpdate(check.category, (n) => FieldValue.increment(n), now),
        {
          merge: true,
        },
      );
    });
    return { ok: true };
  },
);
