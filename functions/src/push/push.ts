// Hearth content-free push: the pure decisions behind the hearthPing trigger. A ping says only
// "something changed in circle X"; the server never learns what, about whom or by whom. The
// notification is the same generic text for everyone, localized on each device from a key, and the
// app fetches and decrypts the change from the mailbox after the person opens it. No AI (ADR-01).
import type { MulticastMessage } from 'firebase-admin/messaging';

export const CIRCLE_ID = /^[A-Za-z0-9_-]{22}$/;
export const SLOT_ID = /^[A-Za-z0-9_-]{22}$/;
const TOKEN = /^[A-Za-z0-9:_-]{20,4096}$/;

/** Per circle: at most one push per 30 s and 12 per hour. Anything over is dropped, not queued. */
export const MIN_GAP_MS = 30_000;
export const MAX_PER_HOUR = 12;
const HOUR_MS = 3_600_000;
/** Most devices one circle may wake (a family, not a broadcast list). */
export const MAX_TARGETS = 50;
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

/** The sender's slot from a ping document, or undefined for anything malformed. */
export function checkPing(data: unknown): { slot: string } | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const slot = (data as { slot?: unknown }).slot;
  return typeof slot === 'string' && SLOT_ID.test(slot) ? { slot } : undefined;
}

export interface RateState {
  readonly windowStart: number;
  readonly count: number;
  readonly lastAt: number;
}

/** The next limiter state, or undefined when this push must be dropped. */
export function nextRate(prev: unknown, now: number): RateState | undefined {
  const p = readRate(prev);
  if (p === undefined) return { windowStart: now, count: 1, lastAt: now };
  if (now - p.lastAt < MIN_GAP_MS) return undefined;
  if (now - p.windowStart >= HOUR_MS) return { windowStart: now, count: 1, lastAt: now };
  if (p.count >= MAX_PER_HOUR) return undefined;
  return { windowStart: p.windowStart, count: p.count + 1, lastAt: now };
}

function readRate(v: unknown): RateState | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { windowStart, count, lastAt } = v as Record<string, unknown>;
  return typeof windowStart === 'number' && typeof count === 'number' && typeof lastAt === 'number'
    ? { windowStart, count, lastAt }
    : undefined;
}

export interface Registration {
  readonly slot: string;
  readonly token: unknown;
  /** ms since epoch, or null when unknown. */
  readonly expireAt: number | null;
  readonly updatedAt: number | null;
}

export interface Targets {
  /** One entry per distinct live token, the sender's own token excluded. */
  readonly send: readonly { readonly slot: string; readonly token: string }[];
  /** Slots to delete now: malformed, expired, or an older duplicate of a token. */
  readonly prune: readonly string[];
}

/**
 * Who gets the push: every registered device of the circle except the sender. The sender is
 * excluded by slot and by token (a device that re-registered under a new slot after a rekey still
 * isn't woken by its own alert). A token registered twice gets one push; the older slot is pruned.
 */
export function pushTargets(regs: readonly Registration[], sender: string, now: number): Targets {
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
  const senderTokens = new Set(live.filter((r) => r.slot === sender).map((r) => r.token));
  const newest = new Map<string, { slot: string; token: string; updatedAt: number }>();
  for (const r of live) {
    const seen = newest.get(r.token);
    if (seen === undefined) newest.set(r.token, r);
    else if (r.updatedAt > seen.updatedAt) {
      prune.push(seen.slot);
      newest.set(r.token, r);
    } else prune.push(r.slot);
  }
  const send = [...newest.values()]
    .filter((r) => r.slot !== sender && !senderTokens.has(r.token))
    .slice(0, MAX_TARGETS)
    .map(({ slot, token }) => ({ slot, token }));
  return { send, prune };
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
