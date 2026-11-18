// The OpenCriteria read-only API (ECO-01), pure: routing, responses and a per-client rate limit.
// The HTTP function (openCriteria.ts) loads the latest dataset and hands it here.
//   GET /api/opencriteria/v1                    dataset metadata (license, source, counts)
//   GET /api/opencriteria/v1/trials             every trial's ID, title, phase, scope, status
//   GET /api/opencriteria/v1/trials/{NCT ID}    one trial's compiled rules
import type { OpenDataset, OpenTrial } from './dataset.js';

export const API_BASE = '/api/opencriteria/v1';

export interface ApiResponse {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
}

/** Public, cacheable for everyone: the CDN answers most requests. */
const CACHED = { 'Cache-Control': 'public, max-age=300, s-maxage=3600' };
const SHORT = { 'Cache-Control': 'public, max-age=60' };
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const error = (status: number, code: string, headers = SHORT): ApiResponse => ({
  status,
  body: { error: code },
  headers,
});

const meta = (d: OpenDataset) => ({
  dataset: d.dataset,
  version: d.version,
  generatedAt: d.generatedAt,
  scope: d.scope,
  schemas: d.schemas,
  license: d.license,
  source: d.source,
  disclaimer: d.disclaimer,
  count: d.count,
});

const summary = (t: OpenTrial) => ({
  nctId: t.nctId,
  title: t.title,
  phase: t.phase,
  scope: t.scope,
  ...(t.lastUpdated === undefined ? {} : { lastUpdated: t.lastUpdated }),
  reviewStatus: t.review.status,
  rules: t.hard.length,
  questions: t.soft.length,
});

const NCT_PATH = new RegExp(`^${API_BASE}/trials/(NCT[0-9]{8})$`);

/** Answers one GET request. `dataset` undefined: nothing published yet (503). */
export function route(path: string, dataset: OpenDataset | undefined): ApiResponse {
  const p = path.replace(/\/+$/, '');
  if (p !== API_BASE && !p.startsWith(`${API_BASE}/`)) return error(404, 'NOT_FOUND');
  if (dataset === undefined) return error(503, 'NOT_PUBLISHED_YET');
  if (p === API_BASE) return { status: 200, body: meta(dataset), headers: CACHED };
  if (p === `${API_BASE}/trials`) {
    return {
      status: 200,
      body: {
        version: dataset.version,
        license: dataset.license.id,
        count: dataset.count,
        trials: dataset.trials.map(summary),
      },
      headers: CACHED,
    };
  }
  const m = p.match(NCT_PATH);
  if (m?.[1] === undefined) return error(404, 'NOT_FOUND');
  const trial = dataset.trials.find((t) => t.nctId === m[1]);
  if (trial === undefined) return error(404, 'TRIAL_NOT_IN_DATASET');
  return {
    status: 200,
    body: {
      version: dataset.version,
      license: dataset.license,
      source: dataset.source,
      disclaimer: dataset.disclaimer,
      trial,
    },
    headers: CACHED,
  };
}

/**
 * The latest dataset, cached per instance. `read` returns a stored file's text, or undefined when
 * it does not exist. A failed refresh keeps serving the last good copy.
 */
export function datasetLoader(
  read: (name: string) => Promise<string | undefined>,
  latestFile: string,
  now: () => number = Date.now,
  ttlMs = 5 * 60_000,
): () => Promise<OpenDataset | undefined> {
  let cached: { at: number; dataset: OpenDataset | undefined } | undefined;
  return async () => {
    if (cached !== undefined && now() - cached.at < ttlMs) return cached.dataset;
    try {
      const pointer = await read(latestFile);
      if (pointer === undefined) {
        cached = { at: now(), dataset: undefined };
        return undefined;
      }
      const { version, path } = JSON.parse(pointer) as { version?: unknown; path?: unknown };
      if (typeof path !== 'string' || typeof version !== 'number') throw new Error('BAD_POINTER');
      if (cached?.dataset?.version === version) {
        cached = { at: now(), dataset: cached.dataset };
        return cached.dataset;
      }
      const text = await read(path.replace(/^\//, ''));
      if (text === undefined) throw new Error('MISSING_DATASET');
      cached = { at: now(), dataset: JSON.parse(text) as OpenDataset };
      return cached.dataset;
    } catch {
      return cached?.dataset;
    }
  };
}

/**
 * Token bucket per client, in memory per instance (the function caps its instances, and the CDN
 * absorbs repeats). Keys are salted hashes, never addresses, and nothing is logged or stored.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly perMinute: number,
    private readonly now: () => number = Date.now,
    private readonly maxClients = 10_000,
  ) {}

  /** Seconds to wait, or 0 when the request may go ahead. */
  take(client: string): number {
    const t = this.now();
    const rate = this.perMinute / 60_000;
    const b = this.buckets.get(client) ?? { tokens: this.perMinute, at: t };
    const tokens = Math.min(this.perMinute, b.tokens + (t - b.at) * rate);
    if (tokens < 1) {
      this.buckets.set(client, { tokens, at: t });
      return Math.max(1, Math.ceil((1 - tokens) / rate / 1000));
    }
    if (!this.buckets.has(client) && this.buckets.size >= this.maxClients) {
      // Bounded memory: forget the oldest clients first.
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
    this.buckets.delete(client);
    this.buckets.set(client, { tokens: tokens - 1, at: t });
    return 0;
  }
}
