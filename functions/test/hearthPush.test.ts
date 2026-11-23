import { readFileSync } from 'node:fs';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  checkPing,
  CIRCLE_GAP_MS,
  deadSlots,
  flushCircle,
  hearthMessage,
  MAX_SKEW_MS,
  MAX_SLOTS,
  nextSlotRate,
  overCap,
  pingMac,
  planCircle,
  pushTargets,
  SLOT_GAP_MS,
  SLOT_MAX_PER_HOUR,
  STALE_FLUSH_MS,
  verifyPing,
} from '../src/push/push.js';
import { capRegistrations, runHearthPing } from '../src/push/run.js';

const VECTORS = JSON.parse(
  readFileSync(new URL('../../packages/conformance/hearth/push.json', import.meta.url), 'utf8'),
) as { key: string; pings: { pingId: string; ts: number; mac: string }[] };

const CIRCLE = 'AbCdEfGhIjKlMnOpQrStUv';
const slot = (c: string) => c.repeat(22);
const token = (c: string) => `tok_${c.repeat(30)}`;
const KEY = VECTORS.key;
const NOW = Date.parse('2026-11-21T10:00:00Z');

describe('pingMac (shared vectors with web, Android and iOS)', () => {
  it('matches every vector', () => {
    for (const p of VECTORS.pings) expect(pingMac(KEY, p.pingId, p.ts)).toBe(p.mac);
  });
});

describe('checkPing', () => {
  it('reads slot, timestamp and MAC and refuses anything else', () => {
    const p = { slot: slot('a'), ts: NOW, mac: 'm'.repeat(22) };
    expect(checkPing(p)).toEqual(p);
    expect(checkPing({ ...p, slot: 'short' })).toBeUndefined();
    expect(checkPing({ ...p, ts: '1' })).toBeUndefined();
    expect(checkPing({ ...p, mac: 'x' })).toBeUndefined();
    expect(checkPing(undefined)).toBeUndefined();
  });
});

describe('verifyPing', () => {
  const reg = { slot: slot('a'), token: token('a'), key: KEY, expireAt: NOW + 1, updatedAt: NOW };
  const ping = (ts = NOW, id = 'Pp0123456789abcdefghij') => ({
    slot: slot('a'),
    ts,
    mac: pingMac(KEY, id, ts),
  });

  it('accepts a ping signed by the registered slot', () => {
    expect(verifyPing(reg, ping(), 'Pp0123456789abcdefghij', NOW)).toBe(true);
  });
  it('refuses an unregistered or expired slot, a wrong MAC, another ping id or a stale time', () => {
    expect(verifyPing(undefined, ping(), 'Pp0123456789abcdefghij', NOW)).toBe(false);
    expect(verifyPing({ ...reg, expireAt: NOW }, ping(), 'Pp0123456789abcdefghij', NOW)).toBe(false);
    expect(verifyPing({ ...reg, key: undefined }, ping(), 'Pp0123456789abcdefghij', NOW)).toBe(false);
    expect(verifyPing(reg, { ...ping(), mac: 'A'.repeat(22) }, 'Pp0123456789abcdefghij', NOW)).toBe(
      false,
    );
    expect(verifyPing(reg, ping(), 'Zz0123456789abcdefghij', NOW)).toBe(false);
    const old = NOW - MAX_SKEW_MS - 1;
    expect(verifyPing(reg, ping(old), 'Pp0123456789abcdefghij', NOW)).toBe(false);
  });
});

describe('nextSlotRate (per sender slot)', () => {
  it('admits, refuses replays and enforces the gap', () => {
    const a = nextSlotRate(undefined, NOW, NOW);
    expect(a).toEqual({ windowStart: NOW, count: 1, lastAt: NOW, lastTs: NOW });
    expect(nextSlotRate(a, NOW, NOW + SLOT_GAP_MS)).toBeUndefined(); // same timestamp: replay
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

describe('planCircle (circle-wide gap, never dropping)', () => {
  it('sends now when the gap has passed, leaving out the sender', () => {
    const p = planCircle({ lastSentAt: NOW - CIRCLE_GAP_MS }, 'p1', slot('a'), NOW);
    expect(p).toEqual({ kind: 'SEND_NOW', next: { lastSentAt: NOW }, exclude: [slot('a')] });
  });
  it('defers a ping that comes too soon, then coalesces the next ones into it', () => {
    const d = planCircle({ lastSentAt: NOW - 1000 }, 'p1', slot('a'), NOW);
    expect(d).toMatchObject({ kind: 'DEFER', due: NOW - 1000 + CIRCLE_GAP_MS });
    const c = planCircle(d.next, 'p2', slot('b'), NOW + 10);
    expect(c.kind).toBe('COALESCED');
    expect(c.next.pending?.senders).toEqual([slot('a'), slot('b')]);
    expect(c.next.pending?.owner).toBe('p1');
    // The owner flushes it to everyone (two senders: neither is left out).
    expect(flushCircle(c.next, 'p1', NOW + CIRCLE_GAP_MS)).toEqual({
      next: { lastSentAt: NOW + CIRCLE_GAP_MS },
      exclude: [],
    });
    expect(flushCircle(c.next, 'p2', NOW + CIRCLE_GAP_MS)).toBeUndefined();
  });
  it('takes over a deferred push whose owner never sent it', () => {
    const d = planCircle({ lastSentAt: NOW - 1000 }, 'p1', slot('a'), NOW);
    const late = NOW + CIRCLE_GAP_MS + STALE_FLUSH_MS + 1;
    const p = planCircle(d.next, 'p2', slot('a'), late);
    expect(p).toEqual({ kind: 'SEND_NOW', next: { lastSentAt: late }, exclude: [slot('a')] });
  });
});

describe('pushTargets', () => {
  const reg = (s: string, t: unknown, updatedAt = NOW - 1000, expireAt: number | null = NOW + 1) => ({
    slot: s,
    token: t,
    updatedAt,
    expireAt,
  });

  it('wakes every other device, never the sender', () => {
    const r = pushTargets(
      [reg(slot('a'), token('a')), reg(slot('b'), token('b')), reg(slot('c'), token('c'))],
      [slot('a')],
      NOW,
    );
    expect(r.send.map((x) => x.slot).sort()).toEqual([slot('b'), slot('c')]);
    expect(r.prune).toEqual([]);
  });
  it('excludes the sender by token too (an old slot of the same device)', () => {
    const r = pushTargets(
      [reg(slot('a'), token('a'), NOW - 10), reg(slot('z'), token('a'), NOW - 5)],
      [slot('z')],
      NOW,
    );
    expect(r.send).toEqual([]);
    expect(r.prune).toEqual([slot('a')]);
  });
  it('sends one push per token and prunes the older duplicate', () => {
    const r = pushTargets(
      [reg(slot('b'), token('b'), NOW - 10), reg(slot('c'), token('b'), NOW - 5)],
      [slot('a')],
      NOW,
    );
    expect(r.send).toEqual([{ slot: slot('c'), token: token('b') }]);
    expect(r.prune).toEqual([slot('b')]);
  });
  it('prunes expired and malformed registrations', () => {
    const r = pushTargets(
      [reg(slot('b'), token('b'), NOW, NOW - 1), reg(slot('c'), 'bad token'), reg('x', token('d'))],
      [slot('a')],
      NOW,
    );
    expect(r.send).toEqual([]);
    expect(r.prune).toEqual([slot('b'), slot('c'), 'x']);
  });
  it('keeps the newest devices over the cap and prunes the oldest, whatever their ids', () => {
    const regs = Array.from({ length: MAX_SLOTS + 3 }, (_, i) => {
      const id = `s${String(i).padStart(21, '0')}`;
      return reg(id, `tok_${id}_padding_padding`, NOW - (MAX_SLOTS + 3 - i) * 1000);
    });
    const r = pushTargets(regs, [], NOW);
    expect(r.send).toHaveLength(MAX_SLOTS);
    expect(r.prune).toEqual([regs[2]?.slot, regs[1]?.slot, regs[0]?.slot]);
    expect(overCap(regs)).toEqual(r.prune);
  });
});

describe('hearthMessage', () => {
  it('is identical for every circle and carries no content', () => {
    const m = hearthMessage([token('b')]);
    expect(m.tokens).toEqual([token('b')]);
    expect(m.data).toEqual({ t: 'hearth' });
    expect(m).not.toHaveProperty('notification');
    expect(m.apns?.payload?.aps.alert).toEqual({
      title: 'Inclusion',
      body: 'Inclusion has an update.',
      titleLocKey: 'hearthPush_title',
      locKey: 'hearthPush_body',
    });
    const text = JSON.stringify({ ...m, tokens: [] });
    expect(text).not.toContain(CIRCLE);
    expect(text).not.toMatch(/RED_FLAG|call|Rosa/);
  });
});

describe('deadSlots', () => {
  it('keeps transient failures and drops unregistered tokens', () => {
    const sent = [{ slot: slot('b') }, { slot: slot('c') }, { slot: slot('d') }];
    expect(
      deadSlots(sent, [
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        { success: false, error: { code: 'messaging/internal-error' } },
        { success: true },
      ]),
    ).toEqual([slot('b')]);
  });
});

// ---- runHearthPing against an in-memory Firestore and Messaging ----

type Doc = Record<string, unknown>;
function fakeDb(initial: Record<string, Doc> = {}) {
  const docs = new Map(Object.entries(initial));
  const ref = (path: string) => ({
    path,
    delete: async () => void docs.delete(path),
    get: async () => ({ data: () => docs.get(path) }),
    collection: (c: string) => col(`${path}/${c}`),
  });
  const col = (path: string) => ({
    doc: (id: string) => ref(`${path}/${id}`),
    get: async () => ({
      docs: [...docs.entries()]
        .filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
        .map(([k, v]) => ({ id: k.slice(path.length + 1), data: () => v })),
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

const ts = (ms: number) => Timestamp.fromMillis(ms);
const pushDoc = (t: string, updated = NOW - 1000) => ({
  token: t,
  key: KEY,
  updatedAt: ts(updated),
  expireAt: ts(NOW + 86_400_000),
});
const base = `circles/${CIRCLE}`;
const signed = (id: string, from: string, at = NOW) => ({ slot: from, ts: at, mac: pingMac(KEY, id, at) });
const P1 = 'Pp0123456789abcdefghij';
const P2 = 'Qq0123456789abcdefghij';

function deps(db: Firestore, m: ReturnType<typeof fakeMessaging>, clock = { t: NOW }) {
  return {
    db,
    messaging: m as never,
    now: () => clock.t,
    sleep: async (ms: number) => {
      clock.t += ms;
    },
  };
}

describe('runHearthPing', () => {
  const family = () => ({
    [`${base}/hearthPush/${slot('a')}`]: pushDoc(token('a')),
    [`${base}/hearthPush/${slot('b')}`]: pushDoc(token('b')),
    [`${base}/hearthPush/${slot('c')}`]: pushDoc(token('c')),
  });

  it('deletes the ping, wakes the other devices and prunes a dead token', async () => {
    const { db, docs } = fakeDb({ ...family(), [`${base}/hearthPing/${P1}`]: signed(P1, slot('a')) });
    const m = fakeMessaging({ [token('c')]: 'messaging/registration-token-not-registered' });
    const r = await runHearthPing(deps(db, m), CIRCLE, P1, signed(P1, slot('a')));
    expect(r).toEqual({ outcome: 'SENT', sent: 1, failed: 1, pruned: 1 });
    expect(m.calls[0]?.tokens.sort()).toEqual([token('b'), token('c')]);
    expect(docs.has(`${base}/hearthPing/${P1}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/${slot('c')}`)).toBe(false);
    expect(docs.get(`hearthPushRate/${CIRCLE}`)).toMatchObject({ lastSentAt: NOW });
  });

  it('ignores a ping from an unregistered slot or with a forged MAC (no budget used)', async () => {
    const { db, docs } = fakeDb(family());
    const m = fakeMessaging();
    const stranger = await runHearthPing(deps(db, m), CIRCLE, P1, signed(P1, slot('x')));
    expect(stranger.outcome).toBe('UNVERIFIED');
    const forged = { ...signed(P1, slot('a')), mac: 'A'.repeat(22) };
    expect((await runHearthPing(deps(db, m), CIRCLE, P1, forged)).outcome).toBe('UNVERIFIED');
    expect(m.calls).toEqual([]);
    expect(docs.has(`hearthPushRate/${CIRCLE}`)).toBe(false);
  });

  it('refuses a replayed ping', async () => {
    const { db } = fakeDb(family());
    const m = fakeMessaging();
    const clock = { t: NOW };
    expect((await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a')))).outcome).toBe(
      'SENT',
    );
    clock.t += 60_000;
    expect((await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a')))).outcome).toBe(
      'SLOT_LIMITED',
    );
  });

  it('never lets one noisy slot starve another device’s alert', async () => {
    const { db } = fakeDb(family());
    const m = fakeMessaging();
    const clock = { t: NOW };
    // Slot b uses its whole hourly budget...
    for (let i = 0; i < SLOT_MAX_PER_HOUR + 3; i++) {
      const id = `B${String(i).padStart(21, '0')}`;
      await runHearthPing(deps(db, m, clock), CIRCLE, id, signed(id, slot('b'), clock.t));
      clock.t += CIRCLE_GAP_MS;
    }
    const before = m.calls.length;
    expect(before).toBe(SLOT_MAX_PER_HOUR);
    // ...and slot a's real alert still goes out.
    const r = await runHearthPing(deps(db, m, clock), CIRCLE, P1, signed(P1, slot('a'), clock.t));
    expect(r.outcome).toBe('SENT');
    expect(m.calls).toHaveLength(before + 1);
  });

  it('coalesces a ping that comes within the gap into one delayed push, never dropping it', async () => {
    const { db } = fakeDb({
      ...family(),
      [`hearthPushRate/${CIRCLE}`]: { lastSentAt: NOW - 1000, pending: null, slots: {} },
    });
    const m = fakeMessaging();
    const clock = { t: NOW };
    // A second ping arrives while the first one is waiting for the gap.
    let second: Promise<unknown> | undefined;
    const d = {
      ...deps(db, m, clock),
      sleep: async (ms: number) => {
        second = runHearthPing(deps(db, m), CIRCLE, P2, signed(P2, slot('b')));
        await second;
        clock.t += ms;
      },
    };
    const r = await runHearthPing(d, CIRCLE, P1, signed(P1, slot('a')));
    expect(await second).toMatchObject({ outcome: 'COALESCED' });
    expect(r.outcome).toBe('SENT');
    // One push, to everyone (two different senders were folded together).
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0]?.tokens.sort()).toEqual([token('a'), token('b'), token('c')]);
  });

  it('refuses a malformed ping, and still deletes it', async () => {
    const { db, docs } = fakeDb({ [`${base}/hearthPing/${P1}`]: { slot: 'x' } });
    const m = fakeMessaging();
    const r = await runHearthPing(deps(db, m), CIRCLE, P1, { slot: 'x' });
    expect(r.outcome).toBe('BAD_PING');
    expect(docs.size).toBe(0);
  });

  it('sends nothing when the sender is the only device', async () => {
    const { db } = fakeDb({ [`${base}/hearthPush/${slot('a')}`]: pushDoc(token('a')) });
    const m = fakeMessaging();
    const r = await runHearthPing(deps(db, m), CIRCLE, P1, signed(P1, slot('a')));
    expect(r.outcome).toBe('NO_TARGETS');
    expect(m.calls).toEqual([]);
  });
});

describe('capRegistrations', () => {
  it('keeps the newest registrations and deletes the oldest over the cap', async () => {
    const init: Record<string, Doc> = {};
    for (let i = 0; i < MAX_SLOTS + 2; i++)
      init[`${base}/hearthPush/s${String(i).padStart(21, '0')}`] = pushDoc(
        `tok_${i}_padding_padding_padding`,
        NOW - (MAX_SLOTS + 2 - i) * 1000,
      );
    const { db, docs } = fakeDb(init);
    expect(await capRegistrations(db, CIRCLE)).toBe(2);
    expect(docs.has(`${base}/hearthPush/s${'0'.repeat(21)}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/s${String(MAX_SLOTS + 1).padStart(21, '0')}`)).toBe(true);
  });
});
