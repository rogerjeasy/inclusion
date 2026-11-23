// Hearth content-free push: the pure decisions behind the hearthPing trigger. A ping says only
// "something changed in circle X"; the server never learns what, about whom or by whom. The
// notification is the same generic text for everyone, localized on each device from a key, and the
// app fetches and decrypts the change from the mailbox after the person opens it. No AI (ADR-01).
//
// Abuse limits (anyone holding a circle id can write to it):
// - A ping counts only when it is signed by a registered, unexpired slot: an HMAC over the ping id
//   and a fresh timestamp, under the push key that slot registered (a per-device key derived on the
//   device from the circle key, never the circle key itself). Timestamps only move forward per slot.
// - Each slot has its own budget, so one noisy (or hostile) slot can't use up the circle's.
// - The circle-wide limit never drops a push: a ping that comes too soon is coalesced into one
//   delayed push, so a real alert is at most delayed by the gap.
// - A circle holds at most MAX_SLOTS registrations; the newest win and older ones are pruned.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { MulticastMessage } from 'firebase-admin/messaging';

export const CIRCLE_ID = /^[A-Za-z0-9_-]{22}$/;
export const SLOT_ID = /^[A-Za-z0-9_-]{22}$/;
const KEY = /^[A-Za-z0-9_-]{22}$/;
const MAC = /^[A-Za-z0-9_-]{22}$/;
const TOKEN = /^[A-Za-z0-9:_-]{20,4096}$/;
const HOUR_MS = 3_600_000;

/** Circle-wide: at most one push per 30 s; anything sooner is coalesced, never dropped. */
export const CIRCLE_GAP_MS = 30_000;
/** A deferred push whose owner never flushed it (crashed) is taken over after this long. */
export const STALE_FLUSH_MS = 90_000;
/** Per slot: at most one counted ping per 10 s and 12 per hour; more from one slot is dropped. */
export const SLOT_GAP_MS = 10_000;
export const SLOT_MAX_PER_HOUR = 12;
/** How far a ping's timestamp may be from the server clock. */
export const MAX_SKEW_MS = 5 * 60_000;
/** Most registrations one circle keeps (a family, not a broadcast list). */
export const MAX_SLOTS = 20;
/** The rate-limit document outlives its window by a day, then the TTL policy removes it. */
export const RATE_TTL_MS = 24 * HOUR_MS;

/** Server-only per-circle limiter: hearthPushRate/{circleId}. */
export const RATE_COLLECTION = 'hearthPushRate';

/** The localization keys every app ships (the generated catalogs: hearthPush.title / .body). */
export const TITLE_KEY = 'hearthPush_title';
export const BODY_KEY = 'hearthPush_body';
/** The fallback a device without the key shows: still generic. */
export const GENERIC_TITLE = 'Inclusion';
export const GENERIC_BODY = 'Inclusion has an update.';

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

const b64url = (b: Buffer) => b.toString('base64url');

/** HMAC-SHA256(key, "<pingId>.<ts>"), first 16 bytes, base64url: what each app computes. */
export function pingMac(key: string, pingId: string, ts: number): string {
  return b64url(
    createHmac('sha256', Buffer.from(key, 'base64url'))
      .update(`${pingId}.${ts}`)
      .digest()
      .subarray(0, 16),
  );
}

export interface Registration {
  readonly slot: string;
  readonly token: unknown;
  readonly key?: unknown;
  /** ms since epoch, or null when unknown. */
  readonly expireAt: number | null;
  readonly updatedAt: number | null;
}

/** Whether the ping was signed by this live registration, with a timestamp near `now`. */
export function verifyPing(
  reg: Registration | undefined,
  ping: Ping,
  pingId: string,
  now: number,
): boolean {
  if (reg === undefined || typeof reg.key !== 'string' || !KEY.test(reg.key)) return false;
  if (reg.expireAt !== null && reg.expireAt <= now) return false;
  if (Math.abs(ping.ts - now) > MAX_SKEW_MS) return false;
  const want = Buffer.from(pingMac(reg.key, pingId, ping.ts));
  const got = Buffer.from(ping.mac);
  return want.length === got.length && timingSafeEqual(want, got);
}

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
  if (now - p.windowStart >= HOUR_MS) return { windowStart: now, count: 1, lastAt: now, lastTs: ts };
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

/** Slot budgets older than an hour are forgotten (their timestamps are outside the skew anyway). */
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
  /** The ping whose invocation sends the deferred push. */
  readonly owner: string;
  readonly senders: readonly string[];
}

export interface CircleRate {
  readonly lastSentAt: number;
  readonly pending?: Pending;
}

export type Plan =
  | { readonly kind: 'SEND_NOW'; readonly next: CircleRate; readonly exclude: readonly string[] }
  | { readonly kind: 'DEFER'; readonly next: CircleRate; readonly due: number }
  | { readonly kind: 'COALESCED'; readonly next: CircleRate };

/** A push coalesced from several senders goes to everyone; from one sender, not back to it. */
export const excludeOf = (senders: readonly string[]): string[] => {
  const u = [...new Set(senders)];
  return u.length === 1 ? u : [];
};

export function readCircleRate(v: unknown): CircleRate {
  if (typeof v !== 'object' || v === null) return { lastSentAt: 0 };
  const { lastSentAt, pending } = v as Record<string, unknown>;
  const last = typeof lastSentAt === 'number' ? lastSentAt : 0;
  if (typeof pending !== 'object' || pending === null) return { lastSentAt: last };
  const { due, owner, senders } = pending as Record<string, unknown>;
  if (typeof due !== 'number' || typeof owner !== 'string' || !Array.isArray(senders))
    return { lastSentAt: last };
  return {
    lastSentAt: last,
    pending: { due, owner, senders: senders.filter((s): s is string => typeof s === 'string') },
  };
}

/** What to do with one accepted ping at the circle level: send now, defer, or join a deferral. */
export function planCircle(prev: CircleRate, pingId: string, sender: string, now: number): Plan {
  const p = prev.pending;
  if (p !== undefined && now > p.due + STALE_FLUSH_MS) {
    // The deferred push's owner never sent it: send it now, with this ping folded in.
    return {
      kind: 'SEND_NOW',
      next: { lastSentAt: now },
      exclude: excludeOf([...p.senders, sender]),
    };
  }
  if (p !== undefined) {
    const senders = p.senders.includes(sender) ? p.senders : [...p.senders, sender].slice(-MAX_SLOTS);
    return { kind: 'COALESCED', next: { lastSentAt: prev.lastSentAt, pending: { ...p, senders } } };
  }
  if (now - prev.lastSentAt >= CIRCLE_GAP_MS)
    return { kind: 'SEND_NOW', next: { lastSentAt: now }, exclude: [sender] };
  const due = prev.lastSentAt + CIRCLE_GAP_MS;
  return {
    kind: 'DEFER',
    due,
    next: { lastSentAt: prev.lastSentAt, pending: { due, owner: pingId, senders: [sender] } },
  };
}

/** The deferred push's owner, once its time has come: who to leave out, or undefined if taken over. */
export function flushCircle(
  prev: CircleRate,
  owner: string,
  now: number,
): { readonly next: CircleRate; readonly exclude: readonly string[] } | undefined {
  if (prev.pending?.owner !== owner) return undefined;
  return { next: { lastSentAt: now }, exclude: excludeOf(prev.pending.senders) };
}

export interface Targets {
  /** One entry per distinct live token, the excluded devices left out. */
  readonly send: readonly { readonly slot: string; readonly token: string }[];
  /** Slots to delete now: malformed, expired, an older duplicate of a token, or over the cap. */
  readonly prune: readonly string[];
}

/**
 * Who gets the push: the circle's newest MAX_SLOTS registered devices, excluding the sender(s) by
 * slot and by token (a device that re-registered under a new slot after a rekey still isn't woken
 * by its own alert). A token registered twice gets one push. Older duplicates and anything over the
 * cap are pruned, never silently skipped.
 */
export function pushTargets(
  regs: readonly Registration[],
  exclude: readonly string[],
  now: number,
): Targets {
  const prune: string[] = [];
  const live: { slot: string; token: string; updatedAt: number }[] = [];
  for (const r of regs) {
    if (!SLOT_ID.test(r.slot) || typeof r.token !== 'string' || !TOKEN.test(r.token)) {
      prune.push(r.slot);
    } else if (r.expireAt !== null && r.expireAt <= now) {
      prune.push(r.slot);
    } else {
      live.push({ slot: r.slot, token: r.token, updatedAt: r.updatedAt ?? 0 });
    }
  }
  // Newest first; ties broken by slot so the order is stable.
  live.sort((a, b) => b.updatedAt - a.updatedAt || (a.slot < b.slot ? -1 : 1));
  const kept: typeof live = [];
  const seen = new Set<string>();
  for (const r of live) {
    if (seen.has(r.token) || kept.length >= MAX_SLOTS) prune.push(r.slot);
    else {
      seen.add(r.token);
      kept.push(r);
    }
  }
  const skip = new Set(exclude);
  const skipTokens = new Set(live.filter((r) => skip.has(r.slot)).map((r) => r.token));
  const send = kept
    .filter((r) => !skip.has(r.slot) && !skipTokens.has(r.token))
    .map(({ slot, token }) => ({ slot, token }));
  return { send, prune };
}

/** Registrations over the cap, oldest first out (run whenever a registration is written). */
export function overCap(regs: readonly Registration[]): string[] {
  return [...regs]
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || (a.slot < b.slot ? -1 : 1))
    .slice(MAX_SLOTS)
    .map((r) => r.slot);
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
  sent: readonly { readonly slot: string }[],
  responses: readonly { readonly success: boolean; readonly error?: { readonly code: string } }[],
): string[] {
  const out: string[] = [];
  responses.forEach((r, i) => {
    const slot = sent[i]?.slot;
    if (!r.success && slot !== undefined && r.error !== undefined && DEAD.has(r.error.code))
      out.push(slot);
  });
  return out;
}
