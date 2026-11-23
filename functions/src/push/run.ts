// One hearthPing, end to end: delete the ping, check it was signed by a registered slot, charge
// that slot's budget, then send now, defer (and send after the circle's gap) or coalesce into a
// deferred push; prune dead, duplicate and over-cap registrations. Firestore, Messaging, the clock
// and sleep are passed in, so tests run it against fakes.
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import {
  checkPing,
  CIRCLE_ID,
  deadSlots,
  flushCircle,
  hearthMessage,
  liveSlots,
  nextSlotRate,
  overCap,
  planCircle,
  pushTargets,
  RATE_COLLECTION,
  RATE_TTL_MS,
  readCircleRate,
  verifyPing,
  type CircleRate,
  type Registration,
  type SlotRate,
} from './push.js';

export type PingOutcome =
  | 'BAD_PING'
  | 'UNVERIFIED'
  | 'SLOT_LIMITED'
  | 'COALESCED'
  | 'TAKEN_OVER'
  | 'NO_TARGETS'
  | 'SENT';

export interface PingResult {
  readonly outcome: PingOutcome;
  readonly sent: number;
  readonly failed: number;
  readonly pruned: number;
}

export interface PingDeps {
  readonly db: Firestore;
  readonly messaging: Pick<Messaging, 'sendEachForMulticast'>;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);
const result = (outcome: PingOutcome): PingResult => ({ outcome, sent: 0, failed: 0, pruned: 0 });

function registration(id: string, x: Record<string, unknown> | undefined): Registration | undefined {
  return x === undefined
    ? undefined
    : { slot: id, token: x.token, key: x.key, expireAt: ms(x.expireAt), updatedAt: ms(x.updatedAt) };
}

export async function runHearthPing(
  deps: PingDeps,
  circleId: string,
  pingId: string,
  data: unknown,
): Promise<PingResult> {
  const { db: database, messaging } = deps;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((t: number) => new Promise<void>((r) => setTimeout(r, t)));
  const circle = database.collection('circles').doc(circleId);
  const pushes = circle.collection('hearthPush');
  // The ping has done its job once it fires: it never lingers, whatever happens next.
  await circle.collection('hearthPing').doc(pingId).delete().catch(() => undefined);
  const ping = checkPing(data);
  if (!CIRCLE_ID.test(circleId) || ping === undefined) return result('BAD_PING');

  const reg = registration(ping.slot, (await pushes.doc(ping.slot).get()).data());
  if (!verifyPing(reg, ping, pingId, now())) return result('UNVERIFIED');

  const rateRef = database.collection(RATE_COLLECTION).doc(circleId);
  const write = (
    tx: { set: (r: typeof rateRef, d: Record<string, unknown>) => unknown },
    c: CircleRate,
    slots: Record<string, SlotRate>,
    at: number,
  ) =>
    tx.set(rateRef, {
      lastSentAt: c.lastSentAt,
      pending: c.pending ?? null,
      slots,
      expireAt: Timestamp.fromMillis(at + RATE_TTL_MS),
    });

  const plan = await database.runTransaction(async (tx) => {
    const t = now();
    const raw = (await tx.get(rateRef)).data() ?? {};
    const slots = liveSlots((raw.slots as Record<string, unknown> | undefined) ?? {}, t);
    const slot = nextSlotRate(slots[ping.slot], ping.ts, t);
    if (slot === undefined) return undefined;
    const p = planCircle(readCircleRate(raw), pingId, ping.slot, t);
    write(tx, p.next, { ...slots, [ping.slot]: slot }, t);
    return p;
  });
  if (plan === undefined) return result('SLOT_LIMITED');
  if (plan.kind === 'COALESCED') return result('COALESCED');

  let exclude = plan.kind === 'SEND_NOW' ? plan.exclude : [];
  if (plan.kind === 'DEFER') {
    await sleep(Math.max(0, plan.due - now()));
    const flushed = await database.runTransaction(async (tx) => {
      const t = now();
      const raw = (await tx.get(rateRef)).data() ?? {};
      const f = flushCircle(readCircleRate(raw), pingId, t);
      if (f === undefined) return undefined;
      write(tx, f.next, liveSlots((raw.slots as Record<string, unknown> | undefined) ?? {}, t), t);
      return f;
    });
    if (flushed === undefined) return result('TAKEN_OVER');
    exclude = flushed.exclude;
  }

  const snap = await pushes.get();
  const regs = snap.docs.flatMap((d) => registration(d.id, d.data()) ?? []);
  const { send, prune } = pushTargets(regs, exclude, now());
  let failed = 0;
  const dead: string[] = [];
  if (send.length > 0) {
    const res = await messaging.sendEachForMulticast(hearthMessage(send.map((s) => s.token)));
    failed = res.failureCount;
    dead.push(...deadSlots(send, res.responses));
  }
  const gone = [...new Set([...prune, ...dead])];
  await Promise.all(gone.map((s) => pushes.doc(s).delete().catch(() => undefined)));
  return {
    outcome: send.length === 0 ? 'NO_TARGETS' : 'SENT',
    sent: send.length - failed,
    failed,
    pruned: gone.length,
  };
}

/** After a registration is written: keep the circle's newest MAX_SLOTS, delete the rest. */
export async function capRegistrations(database: Firestore, circleId: string): Promise<number> {
  if (!CIRCLE_ID.test(circleId)) return 0;
  const pushes = database.collection('circles').doc(circleId).collection('hearthPush');
  const snap = await pushes.get();
  const regs = snap.docs.flatMap((d) => registration(d.id, d.data()) ?? []);
  const gone = overCap(regs);
  await Promise.all(gone.map((s) => pushes.doc(s).delete().catch(() => undefined)));
  return gone.length;
}
