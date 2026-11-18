import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CriteriaProgram1 } from '@inclusion/trials';
import { resolveServePath } from '../src/bundle/paths.js';
import { datasetLoader, RateLimiter, route } from '../src/open/api.js';
import { openDataset, OPEN_LATEST_FILE } from '../src/open/dataset.js';
import { publishOpenCriteria } from '../src/open/publish.js';

const template = JSON.parse(
  readFileSync(
    new URL('../../packages/conformance/fixtures/NCT99000001.json', import.meta.url),
    'utf8',
  ),
) as CriteriaProgram1;
const withContact = {
  ...template,
  sites: [
    {
      facility: 'Synthetic Center',
      city: 'Columbus',
      country: 'United States',
      lat: 40,
      lon: -83,
      status: 'RECRUITING',
      contact: { name: 'A Person', phone: '555-0100', email: 'a@example.org' },
    },
  ],
} as CriteriaProgram1;
const programs = [{ ...withContact, nctId: 'NCT99000002' }, withContact] as CriteriaProgram1[];
const NOW = new Date('2026-11-18T03:00:00Z');

class MemoryBucket {
  files = new Map<string, { data: string; metadata?: Record<string, unknown> }>();
  file(name: string) {
    return {
      save: async (data: string, o: { metadata?: Record<string, unknown> }) => {
        this.files.set(name, { data, ...(o.metadata ? { metadata: o.metadata } : {}) });
      },
    };
  }
}

describe('openDataset', () => {
  it('carries the license, the ClinicalTrials.gov attribution and the rules, never contacts', () => {
    const d = openDataset(12, 'oncology-us', programs, NOW);
    expect(d).toMatchObject({
      dataset: 'OpenCriteria',
      version: 12,
      count: 2,
      license: { id: 'CC-BY-4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      source: { name: 'ClinicalTrials.gov', terms: expect.stringContaining('clinicaltrials.gov') },
    });
    expect(d.source.attribution).toContain('National Library of Medicine');
    expect(d.trials.map((t) => t.nctId)).toEqual(['NCT99000001', 'NCT99000002']);
    expect(d.trials[0]).toMatchObject({
      registryUrl: 'https://clinicaltrials.gov/study/NCT99000001',
      hard: template.hard,
      soft: template.soft,
    });
    const text = JSON.stringify(d);
    expect(text).not.toContain('555-0100');
    expect(text).not.toContain('a@example.org');
    expect(text).not.toContain('"sites"');
  });
});

describe('publishOpenCriteria', () => {
  it('writes the immutable versioned file, then a latest pointer with its hash', async () => {
    const bucket = new MemoryBucket();
    const latest = await publishOpenCriteria(bucket, 12, 'oncology-us', programs, NOW);
    const file = bucket.files.get('open/opencriteria-v12.json');
    expect(file?.metadata).toMatchObject({ cacheControl: 'public, max-age=31536000, immutable' });
    expect(latest).toMatchObject({ version: 12, path: '/open/opencriteria-v12.json', count: 2 });
    expect(latest.sha256).toBe(
      createHash('sha256')
        .update(file?.data ?? '')
        .digest('hex'),
    );
    expect(JSON.parse(bucket.files.get(OPEN_LATEST_FILE)?.data ?? '{}')).toEqual(latest);
  });

  it('is served with open CORS through the Hosting rewrite', () => {
    expect(resolveServePath('/open/latest.json')).toMatchObject({
      object: 'open/latest.json',
      cors: true,
    });
    expect(resolveServePath('/open/opencriteria-v12.json')).toMatchObject({
      object: 'open/opencriteria-v12.json',
      cacheControl: 'public, max-age=31536000, immutable',
      cors: true,
    });
    expect(resolveServePath('/open/../bundles/oncology-us.json')).toBeUndefined();
    expect(resolveServePath('/open/secrets.json')).toBeUndefined();
  });
});

describe('route', () => {
  const d = openDataset(12, 'oncology-us', programs, NOW);

  it('lists trials and returns one trial with its license', () => {
    const list = route('/api/opencriteria/v1/trials', d);
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ version: 12, license: 'CC-BY-4.0', count: 2 });
    expect((list.body as { trials: { nctId: string }[] }).trials[0]).toMatchObject({
      nctId: 'NCT99000001',
      reviewStatus: template.review.status,
    });
    const one = route('/api/opencriteria/v1/trials/NCT99000002', d);
    expect(one).toMatchObject({ status: 200, body: { trial: { nctId: 'NCT99000002' } } });
    expect(one.headers['Cache-Control']).toContain('s-maxage');
    expect(route('/api/opencriteria/v1/', d).body).toMatchObject({ dataset: 'OpenCriteria' });
  });

  it('answers 404 for unknown trials and paths, and 503 before the first dataset', () => {
    expect(route('/api/opencriteria/v1/trials/NCT00000000', d).status).toBe(404);
    expect(route('/api/opencriteria/v1/trials/nct1', d).status).toBe(404);
    expect(route('/api/other', d).status).toBe(404);
    expect(route('/api/opencriteria/v1/trials', undefined)).toMatchObject({
      status: 503,
      body: { error: 'NOT_PUBLISHED_YET' },
    });
  });
});

describe('datasetLoader', () => {
  it('follows the pointer, caches, and keeps the last good copy when a refresh fails', async () => {
    const d = openDataset(12, 'oncology-us', programs, NOW);
    let t = 0;
    let reads = 0;
    let broken = false;
    const files: Record<string, string> = {
      'open/latest.json': JSON.stringify({ version: 12, path: '/open/opencriteria-v12.json' }),
      'open/opencriteria-v12.json': JSON.stringify(d),
    };
    const load = datasetLoader(
      async (name) => {
        reads++;
        if (broken) throw new Error('down');
        return files[name];
      },
      'open/latest.json',
      () => t,
      1000,
    );
    expect((await load())?.version).toBe(12);
    expect(reads).toBe(2);
    await load();
    expect(reads).toBe(2);
    t = 5000;
    broken = true;
    expect((await load())?.version).toBe(12);
  });

  it('returns nothing while no dataset is published', async () => {
    const load = datasetLoader(async () => undefined, 'open/latest.json');
    expect(await load()).toBeUndefined();
  });
});

describe('RateLimiter', () => {
  it('allows a burst up to the limit per client, then asks to wait, then refills', () => {
    let t = 0;
    const r = new RateLimiter(3, () => t);
    expect([r.take('a'), r.take('a'), r.take('a')]).toEqual([0, 0, 0]);
    expect(r.take('a')).toBeGreaterThan(0);
    expect(r.take('b')).toBe(0);
    t = 20_000; // one token back at 3 per minute
    expect(r.take('a')).toBe(0);
  });

  it('keeps memory bounded', () => {
    const r = new RateLimiter(1, () => 0, 2);
    r.take('a');
    r.take('b');
    r.take('c');
    // "a" was forgotten, so it starts with a full bucket again.
    expect(r.take('a')).toBe(0);
  });
});
