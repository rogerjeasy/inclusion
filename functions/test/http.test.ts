import { describe, expect, it, vi } from 'vitest';
import { fetchJsonWithRetry } from '../src/ingest/http.js';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe('fetchJsonWithRetry', () => {
  it('returns the parsed body', async () => {
    const fetch = vi.fn(async () => json({ ok: 1 }));
    await expect(fetchJsonWithRetry('https://x', { fetch })).resolves.toEqual({ ok: 1 });
  });

  it('retries 429 and 5xx with backoff, honouring Retry-After', async () => {
    const sleep = vi.fn(async () => {});
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({}, 429, { 'Retry-After': '7' }))
      .mockResolvedValueOnce(json({ ok: 2 }));
    await expect(
      fetchJsonWithRetry('https://x', { fetch, sleep, baseDelayMs: 100 }),
    ).resolves.toEqual({ ok: 2 });
    expect(sleep.mock.calls).toEqual([[100], [7000]]);
  });

  it('retries network errors, then gives up with a code', async () => {
    const sleep = vi.fn(async () => {});
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(
      fetchJsonWithRetry('https://x', { fetch, sleep, attempts: 3 }),
    ).rejects.toMatchObject({
      code: 'HTTP_NETWORK',
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('does not retry other client errors or bad JSON', async () => {
    const sleep = vi.fn(async () => {});
    const f400 = vi.fn(async () => json({}, 400));
    await expect(fetchJsonWithRetry('https://x', { fetch: f400, sleep })).rejects.toMatchObject({
      code: 'HTTP_400',
    });
    expect(f400).toHaveBeenCalledTimes(1);
    const bad = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(fetchJsonWithRetry('https://x', { fetch: bad, sleep })).rejects.toMatchObject({
      code: 'HTTP_BAD_JSON',
    });
    expect(sleep).not.toHaveBeenCalled();
  });
});
