import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseShowcase } from '../../apps/web/src/application/showcase/parse';
import type { CriteriaProgram } from '../../apps/web/src/domain';
import { publishShowcase, type ShowcaseBucket } from '../src/bundle/showcase.js';

const fixture = (n: string) =>
  JSON.parse(
    readFileSync(new URL(`../../packages/conformance/fixtures/${n}.json`, import.meta.url), 'utf8'),
  ) as CriteriaProgram;
const PROGRAMS = ['NCT99000001', 'NCT99000002', 'NCT99000003', 'NCT99000004', 'NCT99000005'].map(
  fixture,
);
const MANIFEST = { version: 5, trials: 5, gzipBytes: 12_345, builtAt: '2026-11-16T08:00:00.000Z' };
const NOW = new Date('2026-11-16T08:05:00.000Z');

class MemoryBucket implements ShowcaseBucket {
  files = new Map<
    string,
    { data: string; contentType: string; metadata?: Record<string, unknown> }
  >();
  file(name: string) {
    return {
      exists: async (): Promise<[boolean]> => [this.files.has(name)],
      download: async (): Promise<[Buffer]> => [Buffer.from(this.files.get(name)?.data ?? '')],
      save: async (
        data: string,
        o: { contentType: string; metadata?: Record<string, unknown> },
      ) => {
        this.files.set(name, {
          data,
          contentType: o.contentType,
          ...(o.metadata && { metadata: o.metadata }),
        });
      },
    };
  }
}

describe('publishShowcase', () => {
  it('publishes a showcase the app accepts, for the bundle just built', async () => {
    const bucket = new MemoryBucket();
    expect(await publishShowcase(bucket, MANIFEST, PROGRAMS, NOW)).toBe('PUBLISHED');
    const file = bucket.files.get('oncology-us.showcase.json');
    expect(file?.contentType).toBe('application/json');
    expect(file?.metadata).toEqual({ cacheControl: 'public, max-age=3600' });
    const showcase = parseShowcase(JSON.parse(file?.data ?? 'null'));
    expect(showcase?.bundle).toEqual({ version: 5, trials: 5, builtAt: MANIFEST.builtAt });
    expect(showcase?.trials.length).toBeGreaterThan(0);
    expect(showcase?.ledger[0]?.bytesReceived).toBe(12_345);
  });

  it('still publishes when the demo pack for this bundle is unreadable', async () => {
    const bucket = new MemoryBucket();
    await bucket
      .file('oncology-us-v5.demo.json')
      .save('{not json', { contentType: 'application/json' });
    expect(await publishShowcase(bucket, MANIFEST, PROGRAMS, NOW)).toBe('PUBLISHED');
  });

  it('publishes nothing when no synthetic patient has a trial to show', async () => {
    const bucket = new MemoryBucket();
    expect(await publishShowcase(bucket, MANIFEST, [], NOW)).toBe('SKIPPED');
    expect(bucket.files.has('oncology-us.showcase.json')).toBe(false);
  });
});
