import { describe, expect, it, vi } from 'vitest';
import { createBundleTrials, INSTALLED_KEY, type BundleIO } from './bundleTrials';

const BYTES = new TextEncoder().encode('fake bundle bytes').buffer as ArrayBuffer;
const SHA = 'b'.repeat(64);
const manifest = (over: Record<string, unknown> = {}) => ({
  scope: 'oncology-us',
  version: 3,
  path: '/bundles/oncology-us-v3.bundle',
  sha256: SHA,
  bytes: BYTES.byteLength,
  trials: 2,
  schemaVersion: 'facts-onc-1',
  namedQuery: 'oncology-us-trials',
  builtAt: '2026-11-16T08:00:00.000Z',
  ...over,
});

function io(
  opts: {
    manifest?: unknown;
    status?: number;
    offline?: boolean;
    bytes?: ArrayBuffer;
    sha?: string;
    installed?: unknown;
    docs?: unknown[];
    trusted?: boolean;
  } = {},
) {
  const store = new Map<string, string>();
  if (opts.installed !== undefined) store.set(INSTALLED_KEY, JSON.stringify(opts.installed));
  const fetch = vi.fn(async (path: string) => {
    if (opts.offline) throw new TypeError('Failed to fetch');
    if (path === '/bundles/oncology-us.json')
      return new Response(JSON.stringify(opts.manifest ?? manifest()), {
        status: opts.status ?? 200,
      });
    return new Response(opts.bytes ?? BYTES);
  });
  const load = vi.fn(async () => undefined);
  const port: BundleIO = {
    fetch,
    sha256Hex: async () => opts.sha ?? SHA,
    verifyManifest: vi.fn(async () => opts.trusted ?? true),
    load,
    read: async () => opts.docs ?? [],
    getInstalled: () => store.get(INSTALLED_KEY) ?? null,
    setInstalled: (v) => void store.set(INSTALLED_KEY, v),
    now: () => new Date('2026-11-20T00:00:00Z'),
  };
  return { port, fetch, load, store };
}

const installed = {
  version: 3,
  sha256: SHA,
  trials: 2,
  namedQuery: 'oncology-us-trials',
  builtAt: '2026-11-16T08:00:00.000Z',
};

describe('sync', () => {
  it('rejects a manifest that fails the signature check, before downloading anything', async () => {
    const x = io({ trusted: false });
    expect(await createBundleTrials(x.port).sync()).toEqual({
      status: 'unavailable',
      reason: 'invalid',
    });
    expect(x.fetch).toHaveBeenCalledTimes(1);
    expect(x.load).not.toHaveBeenCalled();
  });

  it('keeps the installed bundle when a new manifest is not trusted', async () => {
    const x = io({
      installed,
      trusted: false,
      manifest: manifest({ version: 4, path: '/bundles/oncology-us-v4.bundle' }),
    });
    expect(await createBundleTrials(x.port).sync()).toMatchObject({
      status: 'ready',
      bundle: installed,
      updated: false,
    });
    expect(x.load).not.toHaveBeenCalled();
  });

  it('downloads, verifies and loads a bundle on first use', async () => {
    const x = io();
    const r = await createBundleTrials(x.port).sync();
    expect(r).toEqual({ status: 'ready', bundle: installed, updated: true, stale: false });
    expect(x.load).toHaveBeenCalledWith(BYTES);
    expect(JSON.parse(x.store.get(INSTALLED_KEY) ?? '{}')).toEqual(installed);
    expect(x.fetch.mock.calls.map((c) => c[0])).toEqual([
      '/bundles/oncology-us.json',
      '/bundles/oncology-us-v3.bundle',
    ]);
  });

  it('does not download again when the manifest is unchanged', async () => {
    const x = io({ installed });
    expect(await createBundleTrials(x.port).sync()).toMatchObject({
      status: 'ready',
      updated: false,
    });
    expect(x.fetch).toHaveBeenCalledTimes(1);
    expect(x.load).not.toHaveBeenCalled();
  });

  it('never loads bytes whose hash or length does not match', async () => {
    const bad = io({ sha: 'c'.repeat(64) });
    expect(await createBundleTrials(bad.port).sync()).toEqual({
      status: 'unavailable',
      reason: 'invalid',
    });
    const short = io({ bytes: new ArrayBuffer(3) });
    expect(await createBundleTrials(short.port).sync()).toEqual({
      status: 'unavailable',
      reason: 'invalid',
    });
    expect(bad.load).not.toHaveBeenCalled();
    expect(short.load).not.toHaveBeenCalled();
  });

  it('keeps working offline with the installed bundle, and says when it is stale', async () => {
    const x = io({ offline: true, installed: { ...installed, builtAt: '2026-10-01T00:00:00Z' } });
    expect(await createBundleTrials(x.port).sync()).toMatchObject({
      status: 'ready',
      updated: false,
      stale: true,
    });
  });

  it('says the list is not published yet when the manifest is missing, not that the person is offline', async () => {
    expect(await createBundleTrials(io({ status: 404 }).port).sync()).toEqual({
      status: 'unavailable',
      reason: 'notPublished',
    });
    expect(await createBundleTrials(io({ status: 503 }).port).sync()).toEqual({
      status: 'unavailable',
      reason: 'offline',
    });
  });

  it('reports offline with nothing installed', async () => {
    expect(await createBundleTrials(io({ offline: true }).port).sync()).toEqual({
      status: 'unavailable',
      reason: 'offline',
    });
  });

  it('refuses a manifest for another schema but keeps the installed bundle', async () => {
    const x = io({
      manifest: manifest({ schemaVersion: 'facts-onc-2' }),
      installed: { ...installed, version: 2 },
    });
    expect(await createBundleTrials(x.port).sync()).toMatchObject({
      status: 'ready',
      bundle: { version: 2 },
    });
    expect(
      await createBundleTrials(
        io({ manifest: manifest({ schemaVersion: 'facts-onc-2' }) }).port,
      ).sync(),
    ).toEqual({
      status: 'unavailable',
      reason: 'schema',
    });
  });

  it('treats a malformed manifest as invalid', async () => {
    expect(await createBundleTrials(io({ manifest: { scope: 'x' } }).port).sync()).toEqual({
      status: 'unavailable',
      reason: 'invalid',
    });
  });
});

describe('programs', () => {
  it('returns the programs of the loaded bundle and skips anything malformed', async () => {
    const program = { nctId: 'NCT99000001', hard: [], soft: [], sites: [] };
    const x = io({ installed, docs: [{ program }, { program: { nctId: 1 } }, null] });
    expect(await createBundleTrials(x.port).programs()).toEqual([program]);
  });

  it('is empty before any bundle is installed', async () => {
    expect(await createBundleTrials(io().port).programs()).toEqual([]);
  });

  it('reads the Daily Pulse triage program from the installed bundle, or null', async () => {
    const program = { programVersion: 'triage-program-1', revision: 2 };
    expect(await createBundleTrials(io({ docs: [{ program }] }).port).triageProgram?.()).toBeNull();
    const x = io({ installed, docs: [{ program }] });
    expect(await createBundleTrials(x.port).triageProgram?.()).toEqual(program);
    const failing = io({ installed });
    failing.port.read = async () => {
      throw new Error('cache');
    };
    expect(await createBundleTrials(failing.port).triageProgram?.()).toBeNull();
  });
});
