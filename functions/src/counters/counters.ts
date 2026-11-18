// Content-free routing telemetry (PRV-13) and anonymous impact counters (ECO-04), pure: input
// checks, latency buckets, counter updates and the per-account daily limit. Only aggregate counters
// are stored, per UTC day; nothing per event, never a prompt, a fact, a trial ID or a time finer
// than the day. Every accepted value comes from a closed list, so nothing else can be smuggled in.
import { createHash } from 'node:crypto';

export const TELEMETRY = 'telemetry';
export const IMPACT = 'impact';
export const IMPACT_TOTALS = 'totals';
/** Server-only: per account and day, a call count (never what was sent). Deleted by TTL. */
export const COUNTER_SENDERS = 'counterSenders';

export const PLATFORMS = ['web', 'android', 'ios'] as const;
export const FEATURES = ['judge', 'lens', 'snap', 'interview', 'qa'] as const;
export const ROUTES = ['ON_DEVICE', 'IN_CLOUD', 'RULES_ONLY'] as const;
export const AVAILABILITY = [
  'available',
  'downloadable',
  'downloading',
  'unavailable',
  'unknown',
] as const;
export const FALLBACKS = [
  'none',
  'timeout',
  'busy',
  'quota',
  'malformed',
  'unavailable',
  'disabled',
  'error',
] as const;
export const IMPACT_EVENTS = ['screening_run', 'brief_shared', 'contact_tap'] as const;
export const LATENCY_BUCKETS = ['lt250', 'lt1000', 'lt4000', 'lt8000', 'ge8000'] as const;

export type TelemetryEvent = {
  readonly platform: (typeof PLATFORMS)[number];
  readonly feature: (typeof FEATURES)[number];
  readonly route: (typeof ROUTES)[number];
  readonly availability: (typeof AVAILABILITY)[number];
  readonly latencyMs: number;
  readonly fallback: (typeof FALLBACKS)[number];
};
export type ImpactEvent = (typeof IMPACT_EVENTS)[number];

/** Events one routingTelemetry call may carry (a client batches a screening's calls). */
export const MAX_EVENTS_PER_CALL = 20;
/** Calls per account per UTC day. */
export const TELEMETRY_CALLS_PER_DAY = 40;
export const IMPACT_CALLS_PER_DAY = 20;

const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

const EVENT_KEYS = ['availability', 'fallback', 'feature', 'latencyMs', 'platform', 'route'];

function checkEvent(v: unknown): TelemetryEvent | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const d = v as Record<string, unknown>;
  const keys = Object.keys(d).sort();
  if (keys.length !== EVENT_KEYS.length || keys.some((k, i) => k !== EVENT_KEYS[i])) {
    return undefined;
  }
  if (
    !oneOf(d.platform, PLATFORMS) ||
    !oneOf(d.feature, FEATURES) ||
    !oneOf(d.route, ROUTES) ||
    !oneOf(d.availability, AVAILABILITY) ||
    !oneOf(d.fallback, FALLBACKS) ||
    typeof d.latencyMs !== 'number' ||
    !Number.isFinite(d.latencyMs) ||
    d.latencyMs < 0 ||
    d.latencyMs > 3_600_000
  ) {
    return undefined;
  }
  return {
    platform: d.platform,
    feature: d.feature,
    route: d.route,
    availability: d.availability,
    latencyMs: d.latencyMs,
    fallback: d.fallback,
  };
}

/** One event (contract C5) or a batch `{ events: [...] }` of up to MAX_EVENTS_PER_CALL. */
export function checkTelemetry(data: unknown): TelemetryEvent[] | undefined {
  if (typeof data === 'object' && data !== null && !Array.isArray(data) && 'events' in data) {
    const d = data as Record<string, unknown>;
    if (Object.keys(d).length !== 1 || !Array.isArray(d.events)) return undefined;
    if (d.events.length === 0 || d.events.length > MAX_EVENTS_PER_CALL) return undefined;
    const events = d.events.map(checkEvent);
    return events.every((e): e is TelemetryEvent => e !== undefined) ? events : undefined;
  }
  const e = checkEvent(data);
  return e === undefined ? undefined : [e];
}

export function latencyBucket(ms: number): (typeof LATENCY_BUCKETS)[number] {
  if (ms < 250) return 'lt250';
  if (ms < 1000) return 'lt1000';
  if (ms < 4000) return 'lt4000';
  if (ms < 8000) return 'lt8000';
  return 'ge8000';
}

/** The UTC day, the finest time the counters ever hold. */
export const dayOf = (now: Date) => now.toISOString().slice(0, 10);
export const dailyDoc = (now: Date) => `daily-${dayOf(now)}`;

type Tree = { [k: string]: Tree | unknown };

function addAt(tree: Tree, path: readonly string[], n: number): void {
  const [head, ...rest] = path;
  if (head === undefined) return;
  if (rest.length === 0) {
    tree[head] = ((tree[head] as number | undefined) ?? 0) + n;
    return;
  }
  const next = (tree[head] ??= {}) as Tree;
  addAt(next, rest, n);
}

function mapLeaves(tree: Tree, f: (n: number) => unknown): Tree {
  return Object.fromEntries(
    Object.entries(tree).map(([k, v]) => [
      k,
      typeof v === 'number' ? f(v) : mapLeaves(v as Tree, f),
    ]),
  );
}

/**
 * The merge update for `telemetry/daily-{day}`: `{platform}.{feature}.{route}.{fallback}.{bucket}`
 * and `{platform}.availability.{availability}`, as nested maps (set with merge stores a dotted key
 * as a literal field name), plus the day and a call count.
 */
export function telemetryUpdate(
  events: readonly TelemetryEvent[],
  increment: (n: number) => unknown,
  now: Date,
): Record<string, unknown> {
  const tree: Tree = {};
  for (const e of events) {
    addAt(tree, [e.platform, e.feature, e.route, e.fallback, latencyBucket(e.latencyMs)], 1);
    addAt(tree, [e.platform, 'availability', e.availability], 1);
  }
  return { ...mapLeaves(tree, increment), day: dayOf(now), n: increment(events.length) };
}

export function checkImpact(data: unknown): ImpactEvent | undefined {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined;
  const d = data as Record<string, unknown>;
  if (Object.keys(d).length !== 1 || !oneOf(d.event, IMPACT_EVENTS)) return undefined;
  return d.event;
}

/**
 * The merge updates for `impact/totals` and `impact/daily-{day}`. Demo sessions (anonymous,
 * synthetic patients) count under `demo`, so the public totals count real people's use only.
 */
export function impactUpdate(
  event: ImpactEvent,
  demo: boolean,
  increment: (n: number) => unknown,
  now: Date,
): { totals: Record<string, unknown>; daily: Record<string, unknown> } {
  const counted = demo ? { demo: { [event]: increment(1) } } : { [event]: increment(1) };
  return {
    totals: { ...counted, updatedOn: dayOf(now) },
    daily: { ...counted, day: dayOf(now) },
  };
}

/** The sender key: a namespaced hash of the account ID, never the ID itself. */
export function counterSenderKey(namespace: 'telemetry' | 'impact', uid: string): string {
  return createHash('sha256').update(`inclusion-${namespace}-v1:${uid}`).digest('hex');
}

/** The sender document after one more call, or undefined when the daily limit is reached. */
export function nextSenderState(
  previous: { day?: unknown; n?: unknown } | undefined,
  now: Date,
  perDay: number,
): { day: string; n: number; expireAt: Date } | undefined {
  const day = dayOf(now);
  const n = previous?.day === day && typeof previous.n === 'number' ? previous.n : 0;
  if (n >= perDay) return undefined;
  // Kept two days at most (Firestore TTL on expireAt), only to enforce today's limit.
  const expireAt = new Date(Date.parse(`${day}T00:00:00Z`) + 2 * 86_400_000);
  return { day, n: n + 1, expireAt };
}
