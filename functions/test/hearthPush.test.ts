import { readFileSync } from 'node:fs';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  authenticRegistration,
  capPlan,
  checkPing,
  CIRCLE_GAP_MS,
  CIRCLE_MAX_PER_HOUR,
  deadSlots,
  EMPTY_RATE,
  flushCircle,
  hearthMessage,
  MAX_SKEW_MS,
  MAX_SLOTS,
  nextSlotRate,
  pingMac,
  planCircle,
  pushAuthKey,
  pushTargets,
  registrationMac,
  SLOT_GAP_MS,
  SLOT_MAX_PER_HOUR,
  tokenHash,
  verifyPing,
  type Registration,
} from '../src/push/push.js';
import { capRegistrations, dueCircles, flushPending, runHearthPing } from '../src/push/run.js';

interface Vectors {
  alertKey: string;
  pushAuthKey: string;
  slot: string;
  registration: { token: string; tokenHash: string; ts: number; mac: string };
  pings: { pingId: string; ts: number; mac: string }[];
}
const V = JSON.parse(
  readFileSync(new URL('../../packages/conformance/hearth/push.json', import.meta.url), 'utf8'),
) as Vectors;

const CIRCLE = 'AbCdEfGhIjKlMnOpQrStUv';
const KEY = V.pushAuthKey;
const slot = (c: string) => c.repeat(22);
const token = (c: string) => `tok_${c.repeat(30)}`;
const NOW = Date.parse('2026-11-21T10:00:00Z');

describe('push-auth formats (shared vectors with web, Android and iOS)', () => {
  it('derives the push-auth key, token hash and both MACs', () => {
    expect(pushAuthKey(V.alertKey)).toBe(V.pushAuthKey);
    expect(tokenHash(V.registration.token)).toBe(V.registration.tokenHash);
    expect(registrationMac(KEY, V.slot, V.registration.token, V.registration.ts)).toBe(
      V.registration.mac,
    );
    for (const p of V.pings) expect(pingMac(KEY, p.pingId, V.slot, p.ts)).toBe(p.mac);
  });
});

const reg = (
  s: string,
  t: string,
  updatedAt = NOW - 1000,
  expireAt: number | null = NOW + 86_400_000,
  key = KEY,
): Registration => ({
  slot: s,
  token: t,
  ts: updatedAt,
  mac: registrationMac(key, s, t, updatedAt),
  updatedAt,
  expireAt,
});
const signed = (id: string, from: string, at = NOW, key = KEY) => ({
  slot: from,
  ts: at,
  mac: pingMac(key, id, from, at),
});
const OTHER_KEY = pushAuthKey(Buffer.alloc(32, 9).toString('base64url'));

describe('checkPing and verifyPing', () => {
  it('reads slot, timestamp and MAC and refuses anything else', () => {
    const p = { slot: slot('a'), ts: NOW, mac: 'm'.repeat(22) };
    expect(checkPing(p)).toEqual(p);
    expect(checkPing({ ...p, slot: 'short' })).toBeUndefined();
    expect(checkPing({ ...p, ts: '1' })).toBeUndefined();
    expect(checkPing({ ...p, mac: 'x' })).toBeUndefined();
  });
  it('accepts only a fresh ping a member signed for this id and slot', () => {
    const id = 'Pp0123456789abcdefghij';
    expect(verifyPing(KEY, signed(id, slot('a')), id, NOW)).toBe(true);
    expect(verifyPing(undefined, signed(id, slot('a')), id, NOW)).toBe(false);
    expect(verifyPing(KEY, signed(id, slot('a'), NOW, OTHER_KEY), id, NOW)).toBe(false);
    expect(verifyPing(KEY, { ...signed(id, slot('a')), slot: slot('b') }, id, NOW)).toBe(false);
    expect(verifyPing(KEY, signed(id, slot('a')), 'Zz0123456789abcdefghij', NOW)).toBe(false);
    const old = NOW - MAX_SKEW_MS - 1;
    expect(verifyPing(KEY, signed(id, slot('a'), old), id, NOW)).toBe(false);
  });
  it('accepts only registrations a member signed', () => {
    expect(authenticRegistration(KEY, reg(slot('a'), token('a')))).toBe(true);
    expect(authenticRegistration(KEY, { ...reg(slot('a'), token('a')), token: token('b') })).toBe(
      false,
    );
    expect(authenticRegistration(KEY, reg(slot('a'), token('a'), NOW, NOW + 1, OTHER_KEY))).toBe(
      false,
    );
    expect(authenticRegistration(undefined, reg(slot('a'), token('a')))).toBe(false);
  });
});

describe('nextSlotRate (per sender slot)', () => {
  it('admits, refuses replays and enforces the gap', () => {
    const a = nextSlotRate(undefined, NOW, NOW);
    expect(a).toEqual({ windowStart: NOW, count: 1, lastAt: NOW, lastTs: NOW });
    expect(nextSlotRate(a, NOW, NOW + SLOT_GAP_MS)).toBeUndefined();
    expect(nextSlotRate(a, NOW + 1, NOW + SLOT_GAP_MS - 1)).toBeUndefined();
    expect(nextSlotRate(a, NOW + 1, NOW + SLOT_GAP_MS)?.count).toBe(2);
  });
  it('caps one slot per hour, then opens a new window', () => {
    let s = nextSlotRate(undefined, NOW, NOW);
    for (let i = 1; i < SLOT_MAX_PER_HOUR; i++)
      s = nextSlotRate(s, NOW + i * SLOT_GAP_MS, NOW + i * SLOT_GAP_MS);
    const t = NOW + SLOT_MAX_PER_HOUR * SLOT_GAP_MS;
    expect(nextSlotRate(s, t, t)).toBeUndefined();
    expect(nextSlotRate(s, NOW + 3_600_000, NOW + 3_600_000)?.count).toBe(1);
  });
});

describe('planCircle and flushCircle (never dropping)', () => {
  it('sends now when allowed, leaving out the sender', () => {
    const p = planCircle(EMPTY_RATE, slot('a'), NOW);
    expect(p).toEqual({
      kind: 'SEND_NOW',
      next: { lastSentAt: NOW, windowStart: NOW, count: 1 },
      exclude: [slot('a')],
    });
  });
  it('stores one pending push for pings within the gap and coalesces the next ones', () => {
    const r = { lastSentAt: NOW - 1000, windowStart: NOW - 1000, count: 1 };
    const p = planCircle(r, slot('a'), NOW);
    expect(p.kind).toBe('PENDING');
    expect(p.next.pending).toEqual({ due: NOW - 1000 + CIRCLE_GAP_MS, senders: [slot('a')] });
    const q = planCircle(p.next, slot('b'), NOW + 5);
    expect(q.next.pending?.senders).toEqual([slot('a'), slot('b')]);
    expect(flushCircle(q.next, NOW + 10)).toBeUndefined(); // not due yet
    const f = flushCircle(q.next, NOW - 1000 + CIRCLE_GAP_MS);
    expect(f?.exclude).toEqual([]); // two senders: everyone gets it
    expect(f?.next.pending).toBeUndefined();
    expect(f?.next.count).toBe(2);
  });
  it('holds a hard hourly cap whoever sends, deferring to the next window', () => {
    const full = {
      lastSentAt: NOW - CIRCLE_GAP_MS,
      windowStart: NOW - 60_000,
      count: CIRCLE_MAX_PER_HOUR,
    };
    const p = planCircle(full, slot('z'), NOW);
    expect(p.kind).toBe('PENDING');
    expect(p.next.pending?.due).toBe(NOW - 60_000 + 3_600_000);
  });
  it('folds a pending push into the next allowed ping', () => {
    const r = {
      lastSentAt: NOW - CIRCLE_GAP_MS,
      windowStart: NOW - CIRCLE_GAP_MS,
      count: 1,
      pending: { due: NOW - 1, senders: [slot('a')] },
    };
    const p = planCircle(r, slot('a'), NOW);
    expect(p).toMatchObject({ kind: 'SEND_NOW', exclude: [slot('a')] });
    expect(p.next.pending).toBeUndefined();
  });
});

describe('pushTargets', () => {
  it('wakes every other authenticated device, never the sender', () => {
    const r = pushTargets(
      KEY,
      [reg(slot('a'), token('a')), reg(slot('b'), token('b')), reg(slot('c'), token('c'))],
      [slot('a')],
      NOW,
    );
    expect(r.send.map((x) => x.slot).sort()).toEqual([slot('b'), slot('c')]);
    expect(r.prune).toEqual([]);
  });
  it('prunes unauthenticated, expired and duplicate registrations', () => {
    const forged = reg(slot('f'), token('f'), NOW - 10, NOW + 1, OTHER_KEY);
    const r = pushTargets(
      KEY,
      [
        forged,
        reg(slot('e'), token('e'), NOW - 10, NOW - 1),
        reg(slot('b'), token('b'), NOW - 10),
        reg(slot('c'), token('b'), NOW - 5),
      ],
      [],
      NOW,
    );
    expect(r.send).toEqual([{ slot: slot('c'), token: token('b') }]);
    expect([...r.prune].sort()).toEqual([slot('b'), slot('e'), slot('f')].sort());
  });
  it('excludes the sender by token too (an old slot of the same device)', () => {
    const r = pushTargets(
      KEY,
      [reg(slot('a'), token('a'), NOW - 10), reg(slot('z'), token('a'), NOW - 5)],
      [slot('z')],
      NOW,
    );
    expect(r.send).toEqual([]);
  });
  it('keeps the newest devices over the cap, whatever their ids', () => {
    const regs = Array.from({ length: MAX_SLOTS + 3 }, (_, i) => {
      const id = `s${String(i).padStart(21, '0')}`;
      return reg(id, `tok_${id}_padding_padding`, NOW - (MAX_SLOTS + 3 - i) * 1000);
    });
    const r = pushTargets(KEY, regs, [], NOW);
    expect(r.send).toHaveLength(MAX_SLOTS);
    expect(r.prune).toEqual([regs[2]?.slot, regs[1]?.slot, regs[0]?.slot]);
  });
  it('sends nothing in a circle with no registered push-auth key', () => {
    expect(pushTargets(undefined, [reg(slot('b'), token('b'))], [], NOW).send).toEqual([]);
  });
});

describe('capPlan', () => {
  const full = Array.from({ length: MAX_SLOTS }, (_, i) =>
    reg(
      `s${String(i).padStart(21, '0')}`,
      `tok_${i}_padding_padding_padding`,
      NOW - (MAX_SLOTS - i) * 1000,
    ),
  );
  it('deletes an unauthenticated or stale registration and evicts nothing for it', () => {
    const forged = reg(slot('f'), token('f'), NOW, NOW + 1, OTHER_KEY);
    expect(capPlan(KEY, forged, [...full, forged], NOW)).toEqual([slot('f')]);
    const stale = reg(slot('g'), token('g'), NOW - MAX_SKEW_MS - 1);
    expect(capPlan(KEY, stale, [...full, stale], NOW)).toEqual([slot('g')]);
  });
  it('lets an authenticated registration evict the oldest authenticated one over the cap', () => {
    const mine = reg(slot('n'), token('n'), NOW);
    expect(capPlan(KEY, mine, [...full, mine], NOW)).toEqual([full[0]?.slot]);
  });
});

describe('hearthMessage and deadSlots', () => {
  it('is identical for every circle and carries no content', () => {
    const m = hearthMessage([token('b')]);
    expect(m.data).toEqual({ t: 'hearth' });
    expect(m).not.toHaveProperty('notification');
    expect(m.apns?.payload?.aps.alert).toEqual({
      title: 'Inclusion',
      body: 'Inclusion has an update.',
      titleLocKey: 'hearthPush_title',
      locKey: 'hearthPush_body',
    });
    expect(JSON.stringify({ ...m, tokens: [] })).not.toMatch(new RegExp(`${CIRCLE}|RED_FLAG|Rosa`));
  });
  it('drops only permanently dead tokens', () => {
    expect(
      deadSlots(
        [{ slot: slot('b') }, { slot: slot('c') }],
        [
          { success: false, error: { code: 'messaging/registration-token-not-registered' } },
          { success: false, error: { code: 'messaging/internal-error' } },
        ],
      ),
    ).toEqual([slot('b')]);
  });
});

// ---- the Firestore side, against an in-memory Firestore and Messaging ----

type Doc = Record<string, unknown>;
function fakeDb(initial: Record<string, Doc> = {}) {
  const docs = new Map(Object.entries(initial));
  const ref = (path: string) => ({
    path,
    delete: async () => void docs.delete(path),
    get: async () => ({ data: () => docs.get(path) }),
    collection: (c: string) => col(`${path}/${c}`),
  });
  const list = (path: string) =>
    [...docs.entries()]
      .filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
      .map(([k, v]) => ({ id: k.slice(path.length + 1), data: () => v }));
  const col = (path: string) => ({
    doc: (id: string) => ref(`${path}/${id}`),
    get: async () => ({ docs: list(path) }),
    where: (field: string, _op: '<=', v: number) => ({
      limit: (n: number) => ({
        get: async () => ({
          docs: list(path)
            .filter((d) => typeof d.data()[field] === 'number' && (d.data()[field] as number) <= v)
            .slice(0, n),
        }),
      }),
    }),
  });
  const db = {
    collection: col,
    runTransaction: async <T>(
      fn: (tx: {
        get: (r: { path: string }) => Promise<{ data: () => Doc | undefined }>;
        set: (r: { path: string }, d: Doc) => void;
      }) => Promise<T>,
    ) =>
      fn({
        get: async (r) => ({ data: () => docs.get(r.path) }),
        set: (r, d) => void docs.set(r.path, d),
      }),
  };
  return { db: db as unknown as Firestore, docs };
}

function fakeMessaging(codes: Record<string, string> = {}) {
  const calls: { tokens: string[] }[] = [];
  return {
    calls,
    sendEachForMulticast: async (m: { tokens: string[] }) => {
      calls.push({ tokens: m.tokens });
      const responses = m.tokens.map((t) =>
        codes[t] ? { success: false, error: { code: codes[t] } } : { success: true },
      );
      return {
        responses,
        successCount: responses.filter((r) => r.success).length,
        failureCount: responses.filter((r) => !r.success).length,
      };
    },
  };
}

const base = `circles/${CIRCLE}`;
const stored = (r: Registration): Doc => ({
  token: r.token,
  ts: r.ts,
  mac: r.mac,
  updatedAt: Timestamp.fromMillis(r.updatedAt ?? 0),
  expireAt: Timestamp.fromMillis(r.expireAt ?? 0),
});
const family = (): Record<string, Doc> => ({
  [`${base}/hearthPushAuth/key`]: { key: KEY },
  [`${base}/hearthPush/${slot('a')}`]: stored(reg(slot('a'), token('a'))),
  [`${base}/hearthPush/${slot('b')}`]: stored(reg(slot('b'), token('b'))),
  [`${base}/hearthPush/${slot('c')}`]: stored(reg(slot('c'), token('c'))),
});
const P1 = 'Pp0123456789abcdefghij';
const P2 = 'Qq0123456789abcdefghij';
const deps = (db: Firestore, m: ReturnType<typeof fakeMessaging>, clock = { t: NOW }) => ({
  db,
  messaging: m as never,
  now: () => clock.t,
});

describe('runHearthPing', () => {
  it('deletes the ping, wakes the other devices and prunes a dead token', async () => {
    const { db, docs } = fakeDb({
      ...family(),
      [`${base}/hearthPing/${P1}`]: signed(P1, slot('a')),
    });
    const m = fakeMessaging({ [token('c')]: 'messaging/registration-token-not-registered' });
    const r = await runHearthPing(deps(db, m), CIRCLE, P1, signed(P1, slot('a')));
    expect(r).toEqual({ outcome: 'SENT', sent: 1, failed: 1, pruned: 1 });
    expect(m.calls[0]?.tokens.sort()).toEqual([token('b'), token('c')]);
    expect(docs.has(`${base}/hearthPing/${P1}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/${slot('c')}`)).toBe(false);
  });

  it('ignores a ping no member signed, using no budget', async () => {
    const { db, docs } = fakeDb(family());
    const m = fakeMessaging();
    const r = await runHearthPing(deps(db, m), CIRCLE, P1, signed(P1, slot('x'), NOW, OTHER_KEY));
    expect(r.outcome).toBe('UNVERIFIED');
    expect(m.calls).toEqual([]);
    expect(docs.has(`hearthPushRate/${CIRCLE}`)).toBe(false);
  });

  it('ignores every ping in a circle with no push-auth key', async () => {
    const f = family();
    delete f[`${base}/hearthPushAuth/key`];
    const { db } = fakeDb(f);
    const r = await runHearthPing(deps(db, fakeMessaging()), CIRCLE, P1, signed(P1, slot('a')));
    expect(r.outcome).toBe('UNVERIFIED');
  });

  it('refuses a replayed ping', async () => {
    const { db } = fakeDb(family());
    const m = fakeMessaging();
    const clock = { t: NOW };
    await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a')));
    clock.t += 60_000;
    const again = await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a')));
    expect(again.outcome).toBe('SLOT_LIMITED');
  });

  it('never lets one noisy slot starve another device’s alert', async () => {
    const { db } = fakeDb(family());
    const m = fakeMessaging();
    const clock = { t: NOW };
    for (let i = 0; i < SLOT_MAX_PER_HOUR + 3; i++) {
      const id = `B${String(i).padStart(21, '0')}`;
      await runHearthPing(deps(db, m, clock), CIRCLE, id, signed(id, slot('b'), clock.t));
      clock.t += CIRCLE_GAP_MS;
    }
    expect(m.calls).toHaveLength(SLOT_MAX_PER_HOUR);
    const r = await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a'), clock.t));
    expect(r.outcome).toBe('SENT');
  });

  it('returns at once for a ping within the gap; the scheduled flush sends one coalesced push', async () => {
    const { db } = fakeDb(family());
    const m = fakeMessaging();
    const clock = { t: NOW };
    expect(
      (await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a')))).outcome,
    ).toBe('SENT');
    clock.t += 1000;
    const second = await runHearthPing(
      deps(db, m, clock),
      CIRCLE,
      P2,
      signed(P2, slot('b'), clock.t),
    );
    expect(second.outcome).toBe('PENDING');
    const P3 = 'Rr0123456789abcdefghij';
    clock.t += SLOT_GAP_MS;
    expect(
      (await runHearthPing(deps(db, m, clock), CIRCLE, P3, signed(P3, slot('c'), clock.t))).outcome,
    ).toBe('PENDING');
    expect(await dueCircles(db, clock.t)).toEqual([]);
    expect((await flushPending(deps(db, m, clock), CIRCLE)).outcome).toBe('NOT_DUE');
    clock.t = NOW + CIRCLE_GAP_MS;
    expect(await dueCircles(db, clock.t)).toEqual([CIRCLE]);
    const f = await flushPending(deps(db, m, clock), CIRCLE);
    expect(f.outcome).toBe('SENT');
    expect(m.calls).toHaveLength(2);
    // Coalesced from two senders: every device gets the one push.
    expect(m.calls[1]?.tokens.sort()).toEqual([token('a'), token('b'), token('c')]);
    expect(await dueCircles(db, clock.t + 60_000)).toEqual([]);
  });

  it('refuses a malformed ping, and still deletes it', async () => {
    const { db, docs } = fakeDb({ [`${base}/hearthPing/${P1}`]: { slot: 'x' } });
    const r = await runHearthPing(deps(db, fakeMessaging()), CIRCLE, P1, { slot: 'x' });
    expect(r.outcome).toBe('BAD_PING');
    expect(docs.size).toBe(0);
  });
});

describe('capRegistrations', () => {
  it('deletes a forged registration and keeps every member’s', async () => {
    const forged = reg(slot('f'), token('f'), NOW, NOW + 86_400_000, OTHER_KEY);
    const { db, docs } = fakeDb({
      ...family(),
      [`${base}/hearthPush/${slot('f')}`]: stored(forged),
    });
    expect(await capRegistrations({ db, now: () => NOW }, CIRCLE, slot('f'), stored(forged))).toBe(
      1,
    );
    expect(docs.has(`${base}/hearthPush/${slot('f')}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/${slot('a')}`)).toBe(true);
  });
  it('evicts the oldest member registration only when a member registers over the cap', async () => {
    const init: Record<string, Doc> = { [`${base}/hearthPushAuth/key`]: { key: KEY } };
    for (let i = 0; i < MAX_SLOTS; i++) {
      const id = `s${String(i).padStart(21, '0')}`;
      init[`${base}/hearthPush/${id}`] = stored(
        reg(id, `tok_${i}_padding_padding_padding`, NOW - (MAX_SLOTS - i) * 1000),
      );
    }
    const mine = reg(slot('n'), token('n'), NOW);
    init[`${base}/hearthPush/${slot('n')}`] = stored(mine);
    const { db, docs } = fakeDb(init);
    expect(await capRegistrations({ db, now: () => NOW }, CIRCLE, slot('n'), stored(mine))).toBe(1);
    expect(docs.has(`${base}/hearthPush/s${'0'.repeat(21)}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/${slot('n')}`)).toBe(true);
  });
});
