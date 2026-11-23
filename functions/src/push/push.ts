// Hearth content-free push: the pure decisions behind the hearthPing, hearthPushCap and
// hearthPushFlush functions. A ping says only "something changed in circle X"; the server never
// learns what, about whom or by whom. The notification is the same generic text for everyone,
// localized on each device from a key, and the app fetches and decrypts the change from the
// mailbox after the person opens it. No AI (ADR-01).
//
// Who may push. Knowing a circle id is not enough: every member derives the circle's push-auth key,
// pushAuthKey = HKDF-SHA256(alertKey, salt = "", info = "inclusion-hearth-push-v1"), and one member
// registers it once at circles/{id}/hearthPushAuth/key (create-only). The alert key can't be
// recovered from it and it decrypts nothing. Every registration and every ping carries an HMAC
// under it with a fresh timestamp; anything without a valid one is ignored and deleted. A revoke
// makes a new circle id, so the old key covers nothing new. Vectors:
// packages/conformance/hearth/push.json.
//
// Limits. Per sender slot: a budget, with timestamps that only move forward (no replays). Per
// circle: one push per 30 s and a hard 30 per hour, whoever sent. Neither circle limit drops a
// push: a ping that may not go now is stored as one pending push (several coalesce) with a due
// time, and the scheduled hearthPushFlush sends it. A circle keeps its newest MAX_SLOTS
// authenticated registrations; unauthenticated ones are deleted, never counted.
import { createHash, createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import type { MulticastMessage } from 'firebase-admin/messaging';

export const CIRCLE_ID = /^[A-Za-z0-9_-]{22}$/;
export const SLOT_ID = /^[A-Za-z0-9_-]{22}$/;
const AUTH_KEY = /^[A-Za-z0-9_-]{43}$/;
const MAC = /^[A-Za-z0-9_-]{22}$/;
const TOKEN = /^[A-Za-z0-9:_-]{20,4096}$/;
const HOUR_MS = 3_600_000;

export const PUSH_AUTH_INFO = 'inclusion-hearth-push-v1';
/** How far a registration's or ping's timestamp may be from the server clock. */
export const MAX_SKEW_MS = 5 * 60_000;
/** Circle-wide: at most one push per 30 s and 30 per hour, whoever sent; more waits, never drops. */
export const CIRCLE_GAP_MS = 30_000;
export const CIRCLE_MAX_PER_HOUR = 30;
/** Per slot: at most one counted ping per 10 s and 12 per hour; more from one slot is dropped. */
export const SLOT_GAP_MS = 10_000;
export const SLOT_MAX_PER_HOUR = 12;
/** Most registrations one circle keeps (a family, not a broadcast list). */
export const MAX_SLOTS = 20;
/** The limiter document outlives its last use by a day, then the TTL policy removes it. */
export const RATE_TTL_MS = 24 * HOUR_MS;

/** Server-only per-circle limiter and pending push: hearthPushRate/{circleId}. */
export const RATE_COLLECTION = 'hearthPushRate';

/** The localization keys every app ships (the generated catalogs: hearthPush.title / .body). */
export const TITLE_KEY = 'hearthPush_title';
export const BODY_KEY = 'hearthPush_body';
/** The fallback a device without the key shows: still generic. */
export const GENERIC_TITLE = 'Inclusion';
export const GENERIC_BODY = 'Inclusion has an update.';

const b64url = (b: Buffer) => b.toString('base64url');
const hmac16 = (key: string, text: string) =>
  b64url(createHmac('sha256', Buffer.from(key, 'base64url')).update(text).digest().subarray(0, 16));

/** What each app derives from the circle's alert key (32 bytes, base64url). */
export const pushAuthKey = (alertKey: string): string =>
  b64url(
    Buffer.from(
      hkdfSync('sha256', Buffer.from(alertKey, 'base64url'), Buffer.alloc(0), PUSH_AUTH_INFO, 32),
    ),
  );

export const tokenHash = (token: string): string =>
  b64url(createHash('sha256').update(token).digest());

/** HMAC-SHA256(pushAuthKey, "reg\n<slot>\n<sha256(token)>\n<ts>"), first 16 bytes, base64url. */
export const registrationMac = (key: string, slot: string, token: string, ts: number): string =>
  hmac16(key, `reg\n${slot}\n${tokenHash(token)}\n${ts}`);

/** HMAC-SHA256(pushAuthKey, "ping\n<pingId>\n<slot>\n<ts>"), first 16 bytes, base64url. */
export const pingMac = (key: string, pingId: string, slot: string, ts: number): string =>
  hmac16(key, `ping\n${pingId}\n${slot}\n${ts}`);

const sameMac = (want: string, got: unknown): boolean => {
  if (typeof got !== 'string' || !MAC.test(got)) return false;
  const a = Buffer.from(want);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** The circle's registered push-auth key, or undefined (then nothing in the circle counts). */
export function readAuthKey(data: unknown): string | undefined {
  const k = typeof data === 'object' && data !== null ? (data as { key?: unknown }).key : undefined;
  return typeof k === 'string' && AUTH_KEY.test(k) ? k : undefined;
}

export interface Ping {
  readonly slot: string;
  readonly ts: number;
  readonly mac: string;
}

/** A ping document's fields, or undefined for anything malformed. */
export function checkPing(data: unknown): Ping | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const { slot, ts, mac } = data as Record<string, unknown>;
  return typeof slot === 'string' &&
    SLOT_ID.test(slot) &&
    typeof ts === 'number' &&
    Number.isSafeInteger(ts) &&
    typeof mac === 'string' &&
    MAC.test(mac)
    ? { slot, ts, mac }
    : undefined;
}

/** Whether a member signed this ping, recently. */
export function verifyPing(
  key: string | undefined,
  ping: Ping,
  pingId: string,
  now: number,
): boolean {
  if (key === undefined || Math.abs(ping.ts - now) > MAX_SKEW_MS) return false;
  return sameMac(pingMac(key, pingId, ping.slot, ping.ts), ping.mac);
}

export interface Registration {
  readonly slot: string;
  readonly token: unknown;
  readonly ts?: unknown;
  readonly mac?: unknown;
  /** ms since epoch, or null when unknown. */
  readonly expireAt: number | null;
  readonly updatedAt: number | null;
}

/** Whether a member signed this registration (its timestamp is checked when it is written). */
export function authenticRegistration(key: string | undefined, r: Registration): boolean {
  if (key === undefined || !SLOT_ID.test(r.slot)) return false;
  if (typeof r.token !== 'string' || !TOKEN.test(r.token)) return false;
  if (typeof r.ts !== 'number' || !Number.isSafeInteger(r.ts)) return false;
  return sameMac(registrationMac(key, r.slot, r.token, r.ts), r.mac);
}

/** A registration just written: authentic and fresh, or it is deleted. */
export const freshRegistration = (key: string | undefined, r: Registration, now: number): boolean =>
  authenticRegistration(key, r) && typeof r.ts === 'number' && Math.abs(r.ts - now) <= MAX_SKEW_MS;

export interface SlotRate {
  readonly windowStart: number;
  readonly count: number;
  readonly lastAt: number;
  /** The newest ping timestamp seen from this slot (replays and reordering are refused). */
  readonly lastTs: number;
}

/** The slot's next budget state, or undefined when this ping must be dropped. */
export function nextSlotRate(prev: unknown, ts: number, now: number): SlotRate | undefined {
  const p = readSlotRate(prev);
  if (p === undefined) return { windowStart: now, count: 1, lastAt: now, lastTs: ts };
  if (ts <= p.lastTs) return undefined;
  if (now - p.lastAt < SLOT_GAP_MS) return undefined;
  if (now - p.windowStart >= HOUR_MS)
    return { windowStart: now, count: 1, lastAt: now, lastTs: ts };
  if (p.count >= SLOT_MAX_PER_HOUR) return undefined;
  return { windowStart: p.windowStart, count: p.count + 1, lastAt: now, lastTs: ts };
}

function readSlotRate(v: unknown): SlotRate | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { windowStart, count, lastAt, lastTs } = v as Record<string, unknown>;
  return typeof windowStart === 'number' &&
    typeof count === 'number' &&
    typeof lastAt === 'number' &&
    typeof lastTs === 'number'
    ? { windowStart, count, lastAt, lastTs }
    : undefined;
}

/** Slot budgets idle for an hour are forgotten (their timestamps are outside the skew anyway). */
export function liveSlots(
  slots: Readonly<Record<string, unknown>>,
  now: number,
): Record<string, SlotRate> {
  const out: Record<string, SlotRate> = {};
  for (const [k, v] of Object.entries(slots)) {
    const r = readSlotRate(v);
    if (r && now - r.lastAt < HOUR_MS) out[k] = r;
  }
  return out;
}

export interface Pending {
  readonly due: number;
  readonly senders: readonly string[];
}

export interface CircleRate {
  readonly lastSentAt: number;
  readonly windowStart: number;
  readonly count: number;
  readonly pending?: Pending;
}

export const EMPTY_RATE: CircleRate = { lastSentAt: 0, windowStart: 0, count: 0 };

export function readCircleRate(v: unknown): CircleRate {
  if (typeof v !== 'object' || v === null) return EMPTY_RATE;
  const o = v as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === 'number' ? x : 0);
  const base = {
    lastSentAt: num(o.lastSentAt),
    windowStart: num(o.windowStart),
    count: num(o.count),
  };
  const p = o.pending;
  if (typeof p !== 'object' || p === null) return base;
  const { due, senders } = p as Record<string, unknown>;
  if (typeof due !== 'number' || !Array.isArray(senders)) return base;
  return {
    ...base,
    pending: { due, senders: senders.filter((s): s is string => typeof s === 'string') },
  };
}

/** The earliest time the circle may push again. */
export function nextAllowed(r: CircleRate, now: number): number {
  const gap = r.lastSentAt + CIRCLE_GAP_MS;
  const windowOpen = now - r.windowStart >= HOUR_MS || r.count < CIRCLE_MAX_PER_HOUR;
  return Math.max(gap, windowOpen ? 0 : r.windowStart + HOUR_MS);
}

/** The circle's state after one push at `now` (any pending push is cleared). */
function sent(r: CircleRate, now: number): CircleRate {
  return now - r.windowStart >= HOUR_MS
    ? { lastSentAt: now, windowStart: now, count: 1 }
    : { lastSentAt: now, windowStart: r.windowStart, count: r.count + 1 };
}

/** A push coalesced from several senders goes to everyone; from one sender, not back to it. */
export const excludeOf = (senders: readonly string[]): string[] => {
  const u = [...new Set(senders)];
  return u.length === 1 ? u : [];
};

export type Plan =
  | { readonly kind: 'SEND_NOW'; readonly next: CircleRate; readonly exclude: readonly string[] }
  | { readonly kind: 'PENDING'; readonly next: CircleRate };

/** One accepted ping at the circle level: send now, or store (or join) the pending push. */
export function planCircle(prev: CircleRate, sender: string, now: number): Plan {
  const senders = prev.pending
    ? [...new Set([...prev.pending.senders, sender])].slice(-MAX_SLOTS)
    : [sender];
  const at = nextAllowed(prev, now);
  if (at <= now) return { kind: 'SEND_NOW', next: sent(prev, now), exclude: excludeOf(senders) };
  return { kind: 'PENDING', next: { ...prev, pending: { due: at, senders } } };
}

/** The scheduled flush: send the pending push if its time has come. */
export function flushCircle(
  prev: CircleRate,
  now: number,
): { readonly next: CircleRate; readonly exclude: readonly string[] } | undefined {
  const p = prev.pending;
  if (p === undefined || p.due > now || nextAllowed(prev, now) > now) return undefined;
  return { next: sent(prev, now), exclude: excludeOf(p.senders) };
}

export interface Targets {
  /** One entry per distinct live token, the excluded devices left out. */
  readonly send: readonly { readonly slot: string; readonly token: string }[];
  /** Slots to delete now: unauthenticated, expired, an older duplicate of a token, or over the cap. */
  readonly prune: readonly string[];
}

/**
 * Who gets the push: the circle's newest MAX_SLOTS authenticated devices, excluding the sender(s)
 * by slot and by token (a device that re-registered under a new slot still isn't woken by its own
 * alert). A token registered twice gets one push. Everything else is pruned, never silently skipped.
 */
export function pushTargets(
  key: string | undefined,
  regs: readonly Registration[],
  exclude: readonly string[],
  now: number,
): Targets {
  const { keep, prune } = keepNewest(key, regs, now);
  const skip = new Set(exclude);
  const skipTokens = new Set(keep.filter((r) => skip.has(r.slot)).map((r) => r.token));
  const send = keep
    .filter((r) => !skip.has(r.slot) && !skipTokens.has(r.token))
    .map(({ slot, token }) => ({ slot, token }));
  return { send, prune };
}

function keepNewest(key: string | undefined, regs: readonly Registration[], now: number) {
  const prune: string[] = [];
  const live: { slot: string; token: string; updatedAt: number }[] = [];
  for (const r of regs) {
    if (!authenticRegistration(key, r) || (r.expireAt !== null && r.expireAt <= now))
      prune.push(r.slot);
    else live.push({ slot: r.slot, token: r.token as string, updatedAt: r.updatedAt ?? 0 });
  }
  live.sort((a, b) => b.updatedAt - a.updatedAt || (a.slot < b.slot ? -1 : 1));
  const keep: typeof live = [];
  const seen = new Set<string>();
  for (const r of live) {
    if (seen.has(r.token) || keep.length >= MAX_SLOTS) prune.push(r.slot);
    else {
      seen.add(r.token);
      keep.push(r);
    }
  }
  return { keep, prune };
}

/**
 * After a registration is written. An unauthenticated or stale one is deleted at once and evicts
 * nothing. An authenticated one may push the oldest authenticated registrations over the cap out;
 * expired ones are left to the TTL policy (and skipped when sending).
 */
export function capPlan(
  key: string | undefined,
  written: Registration,
  regs: readonly Registration[],
  now: number,
): string[] {
  if (!freshRegistration(key, written, now)) return [written.slot];
  const others = regs.filter((r) => r.slot !== written.slot);
  const authentic = others.filter((r) => authenticRegistration(key, r));
  const garbage = others.filter((r) => !authenticRegistration(key, r)).map((r) => r.slot);
  const ordered = [written, ...authentic].sort(
    (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || (a.slot < b.slot ? -1 : 1),
  );
  // The registration just written always stays (it is the newest by definition).
  const rest = ordered.filter((r) => r.slot !== written.slot);
  return [...garbage, ...rest.slice(MAX_SLOTS - 1).map((r) => r.slot)];
}

/**
 * The one message every device gets: no circle id, no names, no alert kind, nothing that differs
 * between circles. Web and Android get a data-only message and show the generic text from their own
 * catalog (so it is in the person's language); iOS gets a visible alert whose text is the same
 * catalog key, resolved by the system from the app's string catalog.
 */
export function hearthMessage(tokens: readonly string[]): MulticastMessage {
  return {
    tokens: [...tokens],
    data: { t: 'hearth' },
    android: { priority: 'high', ttl: 86_400_000, collapseKey: 'hearth' },
    apns: {
      headers: { 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-collapse-id': 'hearth' },
      payload: {
        aps: {
          alert: {
            title: GENERIC_TITLE,
            body: GENERIC_BODY,
            titleLocKey: TITLE_KEY,
            locKey: BODY_KEY,
          },
          sound: 'default',
          threadId: 'hearth',
        },
      },
    },
    webpush: { headers: { Urgency: 'high', TTL: '86400', Topic: 'hearth' } },
  };
}

/** FCM errors that mean the token will never work again: delete its slot. */
const DEAD = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/** The slots whose sends failed with a permanent token error (index-aligned with `sent`). */
export function deadSlots(
  sentTo: readonly { readonly slot: string }[],
  responses: readonly { readonly success: boolean; readonly error?: { readonly code: string } }[],
): string[] {
  const out: string[] = [];
  responses.forEach((r, i) => {
    const slot = sentTo[i]?.slot;
    if (!r.success && slot !== undefined && r.error !== undefined && DEAD.has(r.error.code))
      out.push(slot);
  });
  return out;
}
