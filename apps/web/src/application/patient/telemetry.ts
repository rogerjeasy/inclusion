// Content-free routing telemetry (PRV-13) and anonymous impact counters (ECO-04), contract C5.
// Events are kept in memory only, never with a prompt, a fact, a trial ID or a time finer than the
// server's day, and sent in one batch (at most one event per kind of model call) after a screening
// or when the page is hidden. Pure helpers here; PatientProvider owns the buffer and the timing.
import type {
  CountedAvailability,
  CountedFallback,
  CountedFeature,
  CountedRoute,
  ImpactEvent,
  InferenceSource,
  ModelAvailability,
  RoutingEvent,
} from './ports';
import type { JudgeReply } from '../../domain';

/** At most one batch per this many milliseconds, whatever triggers it. */
export const COUNTS_MIN_INTERVAL_MS = 5 * 60_000;
/** Events kept while waiting for a batch (oldest dropped first). */
export const COUNTS_BUFFER_MAX = 200;

export function countedAvailability(a: ModelAvailability | null): CountedAvailability {
  return a === 'available' || a === 'downloadable' || a === 'downloading' || a === 'unavailable'
    ? a
    : 'unknown';
}

/** The route and fallback of one judge call, from what the port returned (never its content). */
export function judgeOutcome(
  reply: JudgeReply,
  source: InferenceSource | null,
): { route: CountedRoute; fallback: CountedFallback } {
  if (reply.kind === 'ERROR') {
    const fallback: CountedFallback =
      reply.error === 'TIMEOUT'
        ? 'timeout'
        : reply.error === 'BUSY'
          ? 'busy'
          : reply.error === 'QUOTA'
            ? 'quota'
            : source === null
              ? 'unavailable'
              : 'error';
    return { route: source ?? 'RULES_ONLY', fallback };
  }
  if (reply.kind === 'TEXT') {
    try {
      JSON.parse(reply.text);
    } catch {
      return { route: source ?? 'ON_DEVICE', fallback: 'malformed' };
    }
  }
  return { route: source ?? 'ON_DEVICE', fallback: 'none' };
}

const ROUTE_ORDER: readonly CountedRoute[] = ['ON_DEVICE', 'IN_CLOUD', 'RULES_ONLY'];

function mostCommon<T extends string>(values: readonly T[], order: readonly T[] = []): T {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort(
    (a, b) =>
      b[1] - a[1] ||
      (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99) ||
      (a[0] < b[0] ? -1 : 1),
  )[0]?.[0] as T;
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1
    ? (s[mid] as number)
    : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

/**
 * One event per kind of model call: its most common route, the median latency on that route,
 * the most common fallback, and the latest availability. The batch says how calls were routed,
 * not how many or when.
 */
export function batchRouting(events: readonly RoutingEvent[]): RoutingEvent[] {
  const features: CountedFeature[] = ['judge', 'lens', 'snap', 'interview', 'qa'];
  const out: RoutingEvent[] = [];
  for (const feature of features) {
    const list = events.filter((e) => e.feature === feature);
    if (list.length === 0) continue;
    const route = mostCommon(
      list.map((e) => e.route),
      ROUTE_ORDER,
    );
    const onRoute = list.filter((e) => e.route === route);
    out.push({
      feature,
      route,
      availability: (list[list.length - 1] as RoutingEvent).availability,
      latencyMs: Math.max(0, Math.round(median(onRoute.map((e) => e.latencyMs)))),
      fallback: mostCommon(
        list.map((e) => e.fallback),
        ['none'],
      ),
    });
  }
  return out;
}

/** Impact events, each kind counted once per batch (a tally, never a log). */
export function batchImpact(events: readonly ImpactEvent[]): ImpactEvent[] {
  const order: ImpactEvent[] = ['screening_run', 'brief_shared', 'contact_tap'];
  return order.filter((e) => events.includes(e));
}

/** Whether a batch may go now. */
export function countsDue(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= COUNTS_MIN_INTERVAL_MS;
}
