// The Hearth push functions' Firestore and Messaging work, with every SDK handle passed in so tests
// run against fakes. Nothing here sleeps: a push that may not go now is stored as the circle's
// pending push, and the scheduled flush sends it once it is due.
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import {
  capPlan,
  checkPing,
  CIRCLE_ID,
  deadSlots,
  flushCircle,
  hearthMessage,
  liveSlots,
  nextSlotRate,
  planCircle,
  pushTargets,
  RATE_COLLECTION,
  RATE_TTL_MS,
  readAuthKey,
  readCircleRate,
  SLOT_ID,
  verifyPing,
  type CircleRate,
  type Registration,
  type SlotRate,
} from './push.js';

export type PingOutcome =
  'BAD_PING' | 'UNVERIFIED' | 'SLOT_LIMITED' | 'PENDING' | 'NOT_DUE' | 'NO_TARGETS' | 'SENT';

export interface PingResult {
  readonly outcome: PingOutcome;
  readonly sent: number;
  readonly failed: number;
  readonly pruned: number;
}

export interface PushDeps {
  readonly db: Firestore;
  readonly messaging: Pick<Messaging, 'sendEachForMulticast'>;
  readonly now?: () => number;
}

const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);
const result = (outcome: PingOutcome): PingResult => ({ outcome, sent: 0, failed: 0, pruned: 0 });

export function registration(id: string, x: Record<string, unknown>): Registration {
  return {
    slot: id,
    token: x.token,
    ts: x.ts,
    mac: x.mac,
    expireAt: ms(x.expireAt),
    updatedAt: ms(x.updatedAt),
  };
}

const circleRef = (database: Firestore, circleId: string) =>
  database.collection('circles').doc(circleId);

async function authKey(database: Firestore, circleId: string): Promise<string | undefined> {
  const snap = await circleRef(database, circleId).collection('hearthPushAuth').doc('key').get();
  return readAuthKey(snap.data());
}

/** The limiter document: the circle's limits, its pending push (if any) and the slot budgets. */
function rateDoc(c: CircleRate, slots: Record<string, SlotRate>, at: number) {
  return {
    lastSentAt: c.lastSentAt,
    windowStart: c.windowStart,
    count: c.count,
    pending: c.pending ?? null,
    // Top-level so the scheduled flush can query what is due.
    pendingDue: c.pending?.due ?? null,
    slots,
    expireAt: Timestamp.fromMillis(at + RATE_TTL_MS),
  };
}

/** Sends the generic notice to the circle's authenticated devices and prunes what is left over. */
async function deliver(
  deps: PushDeps,
  circleId: string,
  key: string | undefined,
  exclude: readonly string[],
  now: number,
): Promise<PingResult> {
  const pushes = circleRef(deps.db, circleId).collection('hearthPush');
  const snap = await pushes.get();
  const regs = snap.docs.map((d) => registration(d.id, d.data()));
  const { send, prune } = pushTargets(key, regs, exclude, now);
  let failed = 0;
  const dead: string[] = [];
  if (send.length > 0) {
    const res = await deps.messaging.sendEachForMulticast(hearthMessage(send.map((s) => s.token)));
    failed = res.failureCount;
    dead.push(...deadSlots(send, res.responses));
  }
  const gone = [...new Set([...prune, ...dead])];
  await Promise.all(
    gone.map((s) =>
      pushes
        .doc(s)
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

/** One ping: delete it, check a member signed it, charge the slot, then send now or store pending. */
export async function runHearthPing(
  deps: PushDeps,
  circleId: string,
  pingId: string,
  data: unknown,
): Promise<PingResult> {
  const now = deps.now ?? Date.now;
  const circle = circleRef(deps.db, circleId);
  // The ping has done its job once it fires: it never lingers, whatever happens next.
  await circle
    .collection('hearthPing')
    .doc(pingId)
    .delete()
    .catch(() => undefined);
  const ping = checkPing(data);
  if (!CIRCLE_ID.test(circleId) || ping === undefined) return result('BAD_PING');
  const key = await authKey(deps.db, circleId);
  if (!verifyPing(key, ping, pingId, now())) return result('UNVERIFIED');

  const rateRef = deps.db.collection(RATE_COLLECTION).doc(circleId);
  const plan = await deps.db.runTransaction(async (tx) => {
    const t = now();
    const raw = (await tx.get(rateRef)).data() ?? {};
    const slots = liveSlots((raw.slots as Record<string, unknown> | undefined) ?? {}, t);
    const slot = nextSlotRate(slots[ping.slot], ping.ts, t);
    if (slot === undefined) return undefined;
    const p = planCircle(readCircleRate(raw), ping.slot, t);
    tx.set(rateRef, rateDoc(p.next, { ...slots, [ping.slot]: slot }, t));
    return p;
  });
  if (plan === undefined) return result('SLOT_LIMITED');
  if (plan.kind === 'PENDING') return result('PENDING');
  return deliver(deps, circleId, key, plan.exclude, now());
}

/** The scheduled flush for one circle: send its pending push if it is due. */
export async function flushPending(deps: PushDeps, circleId: string): Promise<PingResult> {
  const now = deps.now ?? Date.now;
  if (!CIRCLE_ID.test(circleId)) return result('BAD_PING');
  const rateRef = deps.db.collection(RATE_COLLECTION).doc(circleId);
  const f = await deps.db.runTransaction(async (tx) => {
    const t = now();
    const raw = (await tx.get(rateRef)).data() ?? {};
    const out = flushCircle(readCircleRate(raw), t);
    if (out === undefined) return undefined;
    tx.set(
      rateRef,
      rateDoc(out.next, liveSlots((raw.slots as Record<string, unknown>) ?? {}, t), t),
    );
    return out;
  });
  if (f === undefined) return result('NOT_DUE');
  return deliver(deps, circleId, await authKey(deps.db, circleId), f.exclude, now());
}

/** Every circle whose pending push is due (at most `limit` per run). */
export async function dueCircles(database: Firestore, now: number, limit = 200): Promise<string[]> {
  const snap = await database
    .collection(RATE_COLLECTION)
    .where('pendingDue', '<=', now)
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.id);
}

/**
 * After a registration is written: delete it if no member signed it (or it is stale), and keep the
 * circle's newest MAX_SLOTS authenticated registrations. Returns how many slots it deleted.
 */
export async function capRegistrations(
  deps: Pick<PushDeps, 'db' | 'now'>,
  circleId: string,
  slot: string,
  written: Record<string, unknown>,
): Promise<number> {
  if (!CIRCLE_ID.test(circleId) || !SLOT_ID.test(slot)) return 0;
  const pushes = circleRef(deps.db, circleId).collection('hearthPush');
  const key = await authKey(deps.db, circleId);
  const snap = await pushes.get();
  const regs = snap.docs.map((d) => registration(d.id, d.data()));
  const gone = capPlan(key, registration(slot, written), regs, (deps.now ?? Date.now)());
  await Promise.all(
    gone.map((s) =>
      pushes
        .doc(s)
        .delete()
        .catch(() => undefined),
    ),
  );
  return gone.length;
}
