// Aggregates for the console's usage page, pure: content-free routing telemetry (PRV-13) summed
// over days, and the impact counters (ECO-04). The daily documents hold nested counters
// `{platform}.{feature}.{route}.{fallback}.{bucket}` and `{platform}.availability.{state}`.

export const PLATFORMS = ['web', 'android', 'ios'] as const;
export const FEATURES = ['judge', 'lens', 'snap', 'interview', 'qa'] as const;
export const ROUTES = ['ON_DEVICE', 'IN_CLOUD', 'RULES_ONLY'] as const;
export const BUCKETS = ['lt250', 'lt1000', 'lt4000', 'lt8000', 'ge8000'] as const;
export const AVAILABILITY = [
  'available',
  'downloadable',
  'downloading',
  'unavailable',
  'unknown',
] as const;

export type Platform = (typeof PLATFORMS)[number];
export type Feature = (typeof FEATURES)[number];

export interface RouteRow {
  readonly platform: Platform;
  readonly feature: Feature;
  readonly calls: number;
  readonly routes: Readonly<Record<(typeof ROUTES)[number], number>>;
  /** Fallback reasons other than "none", most frequent first. */
  readonly fallbacks: readonly { readonly reason: string; readonly count: number }[];
  readonly latency: Readonly<Record<(typeof BUCKETS)[number], number>>;
}

export interface AvailabilityRow {
  readonly platform: Platform;
  readonly counts: Readonly<Record<(typeof AVAILABILITY)[number], number>>;
  readonly total: number;
}

export interface TelemetrySummary {
  readonly days: number;
  readonly firstDay?: string;
  readonly lastDay?: string;
  readonly events: number;
  readonly rows: readonly RouteRow[];
  readonly availability: readonly AvailabilityRow[];
}

type Doc = Readonly<Record<string, unknown>>;
const obj = (v: unknown): Doc =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Doc) : {};
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const zero = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

export function summarizeTelemetry(days: readonly Doc[]): TelemetrySummary {
  const rows: RouteRow[] = [];
  const availability: AvailabilityRow[] = [];
  for (const platform of PLATFORMS) {
    for (const feature of FEATURES) {
      const routes = zero(ROUTES);
      const latency = zero(BUCKETS);
      const fallbacks = new Map<string, number>();
      for (const d of days) {
        const byRoute = obj(obj(d[platform])[feature]);
        for (const route of ROUTES) {
          for (const [reason, buckets] of Object.entries(obj(byRoute[route]))) {
            for (const bucket of BUCKETS) {
              const n = num(obj(buckets)[bucket]);
              routes[route] += n;
              latency[bucket] += n;
              if (reason !== 'none' && n > 0) {
                fallbacks.set(reason, (fallbacks.get(reason) ?? 0) + n);
              }
            }
          }
        }
      }
      const calls = ROUTES.reduce((s, r) => s + routes[r], 0);
      if (calls === 0) continue;
      rows.push({
        platform,
        feature,
        calls,
        routes,
        latency,
        fallbacks: [...fallbacks]
          .map(([reason, count]) => ({ reason, count }))
          .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
      });
    }
    const counts = zero(AVAILABILITY);
    for (const d of days) {
      const a = obj(obj(d[platform]).availability);
      for (const s of AVAILABILITY) counts[s] += num(a[s]);
    }
    const total = AVAILABILITY.reduce((s, k) => s + counts[k], 0);
    if (total > 0) availability.push({ platform, counts, total });
  }
  const sortedDays = days
    .map((d) => d.day)
    .filter((x): x is string => typeof x === 'string')
    .sort();
  return {
    days: days.length,
    ...(sortedDays[0] === undefined ? {} : { firstDay: sortedDays[0] }),
    ...(sortedDays.at(-1) === undefined ? {} : { lastDay: sortedDays.at(-1) as string }),
    events: days.reduce((s, d) => s + num(d.n), 0),
    rows,
    availability,
  };
}

export const IMPACT_EVENTS = ['screening_run', 'brief_shared', 'contact_tap'] as const;
export type ImpactEvent = (typeof IMPACT_EVENTS)[number];

export interface ImpactSummary {
  /** Signed-in people's use: the public totals. */
  readonly totals: Readonly<Record<ImpactEvent, number>>;
  /** Demo sessions (synthetic patients), counted apart. */
  readonly demo: Readonly<Record<ImpactEvent, number>>;
  readonly updatedOn?: string;
  /** The last days, newest first. */
  readonly daily: readonly { readonly day: string; readonly counts: Record<ImpactEvent, number> }[];
}

export function summarizeImpact(totals: Doc | undefined, daily: readonly Doc[]): ImpactSummary {
  const t = obj(totals);
  const pick = (d: Doc) =>
    Object.fromEntries(IMPACT_EVENTS.map((e) => [e, num(d[e])])) as Record<ImpactEvent, number>;
  return {
    totals: pick(t),
    demo: pick(obj(t.demo)),
    ...(typeof t.updatedOn === 'string' ? { updatedOn: t.updatedOn } : {}),
    daily: daily
      .filter((d) => typeof d.day === 'string')
      .map((d) => ({ day: d.day as string, counts: pick(d) }))
      .sort((a, b) => b.day.localeCompare(a.day)),
  };
}
