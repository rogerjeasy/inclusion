import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import {
  checkPing,
  deadSlots,
  hearthMessage,
  MAX_PER_HOUR,
  MIN_GAP_MS,
  nextRate,
  pushTargets,
} from '../src/push/push.js';
import { runHearthPing } from '../src/push/run.js';

const CIRCLE = 'AbCdEfGhIjKlMnOpQrStUv';
const slot = (c: string) => c.repeat(22);
const token = (c: string) => `tok_${c.repeat(30)}`;
const NOW = Date.parse('2026-11-21T10:00:00Z');

describe('checkPing', () => {
  it('reads the sender slot and refuses anything else', () => {
    expect(checkPing({ slot: slot('a') })).toEqual({ slot: slot('a') });
    expect(checkPing({ slot: 'short' })).toBeUndefined();
    expect(checkPing(undefined)).toBeUndefined();
    expect(checkPing('x')).toBeUndefined();
  });
});

describe('nextRate', () => {
  it('admits the first push and enforces the gap', () => {
    const a = nextRate(undefined, NOW);
    expect(a).toEqual({ windowStart: NOW, count: 1, lastAt: NOW });
    expect(nextRate(a, NOW + MIN_GAP_MS - 1)).toBeUndefined();
    expect(nextRate(a, NOW + MIN_GAP_MS)?.count).toBe(2);
  });
  it('caps the hour, then opens a new window', () => {
    let s = nextRate(undefined, NOW);
    for (let i = 1; i < MAX_PER_HOUR; i++) s = nextRate(s, NOW + i * MIN_GAP_MS);
    expect(s?.count).toBe(MAX_PER_HOUR);
    expect(nextRate(s, NOW + MAX_PER_HOUR * MIN_GAP_MS)).toBeUndefined();
    expect(nextRate(s, NOW + 3_600_000)).toEqual({
      windowStart: NOW + 3_600_000,
      count: 1,
      lastAt: NOW + 3_600_000,
    });
  });
  it('treats a malformed state as none', () => {
    expect(nextRate({ count: 'x' }, NOW)?.count).toBe(1);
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
      slot('a'),
      NOW,
    );
    expect(r.send.map((x) => x.slot)).toEqual([slot('b'), slot('c')]);
    expect(r.prune).toEqual([]);
  });
  it('excludes the sender by token too (an old slot of the same device)', () => {
    const r = pushTargets(
      [reg(slot('a'), token('a'), NOW - 10), reg(slot('z'), token('a'), NOW - 5)],
      slot('z'),
      NOW,
    );
    expect(r.send).toEqual([]);
    expect(r.prune).toEqual([slot('a')]);
  });
  it('sends one push per token and prunes the older duplicate', () => {
    const r = pushTargets(
      [reg(slot('b'), token('b'), NOW - 10), reg(slot('c'), token('b'), NOW - 5)],
      slot('a'),
      NOW,
    );
    expect(r.send).toEqual([{ slot: slot('c'), token: token('b') }]);
    expect(r.prune).toEqual([slot('b')]);
  });
  it('prunes expired and malformed registrations', () => {
    const r = pushTargets(
      [reg(slot('b'), token('b'), NOW, NOW - 1), reg(slot('c'), 'bad token'), reg('x', token('d'))],
      slot('a'),
      NOW,
    );
    expect(r.send).toEqual([]);
    expect(r.prune).toEqual([slot('b'), slot('c'), 'x']);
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
  updatedAt: ts(updated),
  expireAt: ts(NOW + 86_400_000),
});
const base = `circles/${CIRCLE}`;
const PING = 'Pp0123456789abcdefghij';

describe('runHearthPing', () => {
  it('deletes the ping, wakes the other devices and prunes a dead token', async () => {
    const { db, docs } = fakeDb({
      [`${base}/hearthPing/${PING}`]: { slot: slot('a') },
      [`${base}/hearthPush/${slot('a')}`]: pushDoc(token('a')),
      [`${base}/hearthPush/${slot('b')}`]: pushDoc(token('b')),
      [`${base}/hearthPush/${slot('c')}`]: pushDoc(token('c')),
    });
    const m = fakeMessaging({ [token('c')]: 'messaging/registration-token-not-registered' });
    const r = await runHearthPing(db, m as never, CIRCLE, PING, { slot: slot('a') }, new Date(NOW));
    expect(r).toEqual({ outcome: 'SENT', sent: 1, failed: 1, pruned: 1 });
    expect(m.calls).toEqual([{ tokens: [token('b'), token('c')] }]);
    expect(docs.has(`${base}/hearthPing/${PING}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/${slot('c')}`)).toBe(false);
    expect(docs.has(`${base}/hearthPush/${slot('b')}`)).toBe(true);
    expect(docs.get(`hearthPushRate/${CIRCLE}`)).toMatchObject({ count: 1, lastAt: NOW });
  });

  it('drops a ping that comes too soon after the last push', async () => {
    const { db } = fakeDb({
      [`hearthPushRate/${CIRCLE}`]: { windowStart: NOW - 1000, count: 1, lastAt: NOW - 1000 },
      [`${base}/hearthPush/${slot('b')}`]: pushDoc(token('b')),
    });
    const m = fakeMessaging();
    const r = await runHearthPing(db, m as never, CIRCLE, PING, { slot: slot('a') }, new Date(NOW));
    expect(r.outcome).toBe('RATE_LIMITED');
    expect(m.calls).toEqual([]);
  });

  it('refuses a malformed ping, and still deletes it', async () => {
    const { db, docs } = fakeDb({ [`${base}/hearthPing/${PING}`]: { slot: 'x' } });
    const m = fakeMessaging();
    const r = await runHearthPing(db, m as never, CIRCLE, PING, { slot: 'x' }, new Date(NOW));
    expect(r.outcome).toBe('BAD_PING');
    expect(docs.size).toBe(0);
    expect(m.calls).toEqual([]);
  });

  it('sends nothing when the sender is the only device', async () => {
    const { db } = fakeDb({ [`${base}/hearthPush/${slot('a')}`]: pushDoc(token('a')) });
    const m = fakeMessaging();
    const r = await runHearthPing(db, m as never, CIRCLE, PING, { slot: slot('a') }, new Date(NOW));
    expect(r.outcome).toBe('NO_TARGETS');
    expect(m.calls).toEqual([]);
  });
});
