// One hearthPing, end to end: delete the ping, admit it under the circle's rate limit, send the
// generic notification to the circle's other devices and prune dead or duplicate registrations.
// Firestore and Messaging are passed in, so tests run it against fakes.
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import {
  checkPing,
  CIRCLE_ID,
  deadSlots,
  hearthMessage,
  nextRate,
  pushTargets,
  RATE_COLLECTION,
  RATE_TTL_MS,
  type Registration,
} from './push.js';

export type PingOutcome = 'BAD_PING' | 'RATE_LIMITED' | 'NO_TARGETS' | 'SENT';

export interface PingResult {
  readonly outcome: PingOutcome;
  readonly sent: number;
  readonly failed: number;
  readonly pruned: number;
}

const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);

export async function runHearthPing(
  database: Firestore,
  messaging: Pick<Messaging, 'sendEachForMulticast'>,
  circleId: string,
  pingId: string,
  data: unknown,
  now: Date = new Date(),
): Promise<PingResult> {
  const circle = database.collection('circles').doc(circleId);
  // The ping has done its job once it fires: it never lingers, whatever happens next.
  await circle.collection('hearthPing').doc(pingId).delete().catch(() => undefined);
  const ping = checkPing(data);
  if (!CIRCLE_ID.test(circleId) || ping === undefined)
    return { outcome: 'BAD_PING', sent: 0, failed: 0, pruned: 0 };

  const rateRef = database.collection(RATE_COLLECTION).doc(circleId);
  const admitted = await database.runTransaction(async (tx) => {
    const next = nextRate((await tx.get(rateRef)).data(), now.getTime());
    if (next === undefined) return false;
    tx.set(rateRef, { ...next, expireAt: Timestamp.fromMillis(now.getTime() + RATE_TTL_MS) });
    return true;
  });
  if (!admitted) return { outcome: 'RATE_LIMITED', sent: 0, failed: 0, pruned: 0 };

  const snap = await circle.collection('hearthPush').get();
  const regs: Registration[] = snap.docs.map((d) => {
    const x = d.data();
    return { slot: d.id, token: x.token, expireAt: ms(x.expireAt), updatedAt: ms(x.updatedAt) };
  });
  const { send, prune } = pushTargets(regs, ping.slot, now.getTime());
  let failed = 0;
  const dead: string[] = [];
  if (send.length > 0) {
    const res = await messaging.sendEachForMulticast(hearthMessage(send.map((s) => s.token)));
    failed = res.failureCount;
    dead.push(...deadSlots(send, res.responses));
  }
  const gone = [...new Set([...prune, ...dead])];
  await Promise.all(
    gone.map((slot) =>
      circle
        .collection('hearthPush')
        .doc(slot)
        .delete()
        .catch(() => undefined),
    ),
  );
  return {
    outcome: send.length === 0 ? 'NO_TARGETS' : 'SENT',
    sent: send.length - failed,
    failed,
    pruned: gone.length,
  };
}
