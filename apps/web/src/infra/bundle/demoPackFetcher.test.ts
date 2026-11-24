import { createDemoPackFetcher } from './firestoreTrials';

describe('createDemoPackFetcher', () => {
  const served = (versions: readonly number[]) =>
    vi.fn(async (url: string) => {
      const v = Number(/-v(\d+)\.demo\.json$/.exec(url)?.[1]);
      return versions.includes(v)
        ? new Response(JSON.stringify({ bundleVersion: v }), { status: 200 })
        : new Response('', { status: 404 });
    });

  afterEach(() => vi.unstubAllGlobals());

  it('uses this list’s pack when it is published', async () => {
    const fetch = served([6, 7]);
    vi.stubGlobal('fetch', fetch);
    expect(await createDemoPackFetcher()(7)).toEqual({ bundleVersion: 7 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to the newest earlier pack, and fetches each file once', async () => {
    const fetch = served([5]);
    vi.stubGlobal('fetch', fetch);
    const get = createDemoPackFetcher();
    expect(await get(7)).toEqual({ bundleVersion: 5 });
    expect(await get(7)).toEqual({ bundleVersion: 5 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives up after a few lists', async () => {
    vi.stubGlobal('fetch', served([1]));
    expect(await createDemoPackFetcher()(9)).toBeNull();
  });
});
