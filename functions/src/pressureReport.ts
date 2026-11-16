// The Criteria Pressure Map callable (ECO-02). Accepts one randomized category from a signed-in,
// non-anonymous person's device (App Check enforced) and adds it to the public totals. Nothing
// else is stored: no user ID, no time of the report, no log of the payload.
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { PRESSURE_METHOD } from '@inclusion/schema/pressure';
import { db } from './admin.js';
import { checkReport, PRESSURE_COLLECTION, totalsUpdate } from './pressure/report.js';

export const pressureReport = onCall(
  { enforceAppCheck: true, memory: '256MiB', maxInstances: 5 },
  async (req) => {
    const auth = req.auth;
    // Demo sessions are anonymous and synthetic: they never count.
    if (!auth || auth.token.firebase?.sign_in_provider === 'anonymous') {
      throw new HttpsError('permission-denied', 'Sign in to share.');
    }
    const check = checkReport(req.data);
    if (!check.ok) throw new HttpsError('invalid-argument', 'Bad report.');
    await db()
      .collection(PRESSURE_COLLECTION)
      .doc(PRESSURE_METHOD)
      .set(
        totalsUpdate(check.category, (n) => FieldValue.increment(n), new Date()),
        { merge: true },
      );
    return { ok: true };
  },
);
