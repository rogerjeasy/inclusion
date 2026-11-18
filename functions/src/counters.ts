// The routingTelemetry (PRV-13) and impactCount (ECO-04) callables. Same options as
// pressureReport: App Check enforced with single-use tokens, a signed-in session (anonymous demo
// sessions included), and a per-account daily limit. They add to aggregate counters only; nothing
// per call is stored and nothing is logged.
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { db } from './admin.js';
import {
  checkImpact,
  checkTelemetry,
  COUNTER_SENDERS,
  counterSenderKey,
  dailyDoc,
  IMPACT,
  IMPACT_CALLS_PER_DAY,
  IMPACT_TOTALS,
  impactUpdate,
  nextSenderState,
  TELEMETRY,
  TELEMETRY_CALLS_PER_DAY,
  telemetryUpdate,
} from './counters/counters.js';

const OPTIONS = {
  enforceAppCheck: true,
  consumeAppCheckToken: true,
  memory: '256MiB',
  maxInstances: 5,
} as const;

const increment = (n: number) => FieldValue.increment(n);

/** Counts one call against the account's daily limit, or refuses it. */
async function admit(
  database: Firestore,
  namespace: 'telemetry' | 'impact',
  uid: string,
  perDay: number,
  now: Date,
): Promise<void> {
  const sender = database.collection(COUNTER_SENDERS).doc(counterSenderKey(namespace, uid));
  await database.runTransaction(async (tx) => {
    const next = nextSenderState((await tx.get(sender)).data(), now, perDay);
    if (next === undefined) throw new HttpsError('resource-exhausted', 'Try again tomorrow.');
    tx.set(sender, next);
  });
}

function signedIn(req: CallableRequest): { uid: string; demo: boolean } {
  if (req.auth === undefined) throw new HttpsError('unauthenticated', 'Sign in first.');
  return { uid: req.auth.uid, demo: req.auth.token.firebase?.sign_in_provider === 'anonymous' };
}

export const routingTelemetry = onCall(OPTIONS, async (req) => {
  const { uid } = signedIn(req);
  const events = checkTelemetry(req.data);
  if (events === undefined) throw new HttpsError('invalid-argument', 'Bad report.');
  const database = db();
  const now = new Date();
  await admit(database, 'telemetry', uid, TELEMETRY_CALLS_PER_DAY, now);
  // Outside the transaction: increments are atomic, and the daily document is a hot spot.
  await database
    .collection(TELEMETRY)
    .doc(dailyDoc(now))
    .set(telemetryUpdate(events, increment, now), { merge: true });
  return { ok: true };
});

export const impactCount = onCall(OPTIONS, async (req) => {
  const { uid, demo } = signedIn(req);
  const event = checkImpact(req.data);
  if (event === undefined) throw new HttpsError('invalid-argument', 'Bad report.');
  const database = db();
  const now = new Date();
  await admit(database, 'impact', uid, IMPACT_CALLS_PER_DAY, now);
  const update = impactUpdate(event, demo, increment, now);
  const batch = database.batch();
  batch.set(database.collection(IMPACT).doc(IMPACT_TOTALS), update.totals, { merge: true });
  batch.set(database.collection(IMPACT).doc(dailyDoc(now)), update.daily, { merge: true });
  await batch.commit();
  return { ok: true };
});
