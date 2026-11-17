import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LedgerPort } from '../../application';
import { SHOWCASE_FIXTURE } from '../../test/fakeShowcase';
import { createHostedShowcase } from './hostedShowcase';

const ledger = () => {
  const append = vi.fn(() => Promise.resolve());
  return { port: { append, list: vi.fn(), subscribe: vi.fn() } as unknown as LedgerPort, append };
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'content-length': '1234' },
  });

afterEach(() => vi.unstubAllGlobals());

describe('createHostedShowcase', () => {
  it('downloads the public showcase once, without credentials, and records it in the ledger', async () => {
    const fetch = vi.fn(() => Promise.resolve(reply(200, SHOWCASE_FIXTURE)));
    vi.stubGlobal('fetch', fetch);
    const l = ledger();
    const port = createHostedShowcase(l.port);
    expect(await port.load()).toEqual(SHOWCASE_FIXTURE);
    await port.load();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/bundles/oncology-us.showcase.json', {
      credentials: 'omit',
    });
    expect(l.append).toHaveBeenCalledWith(
      expect.objectContaining({
        bytesOut: 0,
        bytesIn: 1234,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      }),
    );
  });

  it('fails when the file is missing or malformed, and tries again next time', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(404, {}))
      .mockResolvedValueOnce(reply(200, { v: 1 }))
      .mockResolvedValueOnce(reply(200, SHOWCASE_FIXTURE));
    vi.stubGlobal('fetch', fetch);
    const port = createHostedShowcase();
    await expect(port.load()).rejects.toThrow();
    await expect(port.load()).rejects.toThrow();
    expect(await port.load()).toEqual(SHOWCASE_FIXTURE);
  });
});
