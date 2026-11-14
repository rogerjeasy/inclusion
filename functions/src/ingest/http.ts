// JSON over HTTPS with bounded retries. ClinicalTrials.gov is public and keyless; requests carry
// no user data, only the registry query.

export interface RetryOptions {
  readonly fetch?: typeof globalThis.fetch;
  readonly attempts?: number;
  readonly baseDelayMs?: number;
  readonly timeoutMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export class HttpError extends Error {
  constructor(
    readonly code: string,
    readonly status?: number,
  ) {
    super(code);
    this.name = 'HttpError';
  }
}

const RETRYABLE = (status: number) => status === 429 || status >= 500;
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Seconds from a Retry-After header, capped at a minute; undefined when absent or a date. */
function retryAfterMs(h: string | null): number | undefined {
  if (h === null) return undefined;
  const s = Number(h);
  return Number.isFinite(s) && s >= 0 ? Math.min(s, 60) * 1000 : undefined;
}

export async function fetchJsonWithRetry(url: string, o: RetryOptions = {}): Promise<unknown> {
  const doFetch = o.fetch ?? globalThis.fetch;
  const attempts = o.attempts ?? 4;
  const base = o.baseDelayMs ?? 1000;
  const sleep = o.sleep ?? defaultSleep;
  let last: HttpError = new HttpError('HTTP_UNREACHABLE');

  for (let i = 0; i < attempts; i++) {
    let wait = base * 2 ** i;
    try {
      const res = await doFetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'inclusion-registry-ingest/1' },
        signal: AbortSignal.timeout(o.timeoutMs ?? 30_000),
      });
      if (res.ok) {
        try {
          return (await res.json()) as unknown;
        } catch {
          throw new HttpError('HTTP_BAD_JSON', res.status);
        }
      }
      last = new HttpError(`HTTP_${res.status}`, res.status);
      if (!RETRYABLE(res.status)) throw last;
      wait = retryAfterMs(res.headers.get('Retry-After')) ?? wait;
    } catch (e) {
      if (e instanceof HttpError && (e.code === 'HTTP_BAD_JSON' || !RETRYABLE(e.status ?? 500)))
        throw e;
      if (!(e instanceof HttpError)) last = new HttpError('HTTP_NETWORK');
    }
    if (i < attempts - 1) await sleep(wait);
  }
  throw last;
}
