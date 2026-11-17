import { describe, expect, it } from 'vitest';
import { bundleFile, nextVersion, resolveServePath, sitesEqual } from '../src/bundle/paths.js';

describe('resolveServePath', () => {
  it('serves the showcase, and nothing that only looks like it', () => {
    expect(resolveServePath('/bundles/oncology-us.showcase.json')).toEqual({
      object: 'oncology-us.showcase.json',
      contentType: 'application/json',
      cacheControl: 'public, max-age=3600',
      gzip: false,
    });
    expect(resolveServePath('/bundles/other.showcase.json')).toBeUndefined();
    expect(resolveServePath('/bundles/oncology-us-v4.showcase.json')).toBeUndefined();
    expect(resolveServePath('/oncology-us.showcase.json')).toBeUndefined();
  });

  it('serves the demo pack of a version, and nothing that only looks like it', () => {
    expect(resolveServePath('/bundles/oncology-us-v4.demo.json')).toEqual({
      object: 'oncology-us-v4.demo.json',
      contentType: 'application/json',
      cacheControl: 'public, max-age=3600',
      gzip: false,
    });
    expect(resolveServePath('/bundles/oncology-us-v0.demo.json')).toBeUndefined();
    expect(resolveServePath('/bundles/../oncology-us-v4.demo.json')).toBeUndefined();
    expect(resolveServePath('/bundles/other-v4.demo.json')).toBeUndefined();
  });

  it('serves the manifest with a short cache', () => {
    expect(resolveServePath('/bundles/oncology-us.json')).toEqual({
      object: 'oncology-us.json',
      contentType: 'application/json',
      cacheControl: 'public, max-age=300',
      gzip: false,
    });
  });

  it('serves versioned bundles as immutable, gzip-encoded files', () => {
    expect(resolveServePath(`/bundles/${bundleFile(43)}`)).toMatchObject({
      object: 'oncology-us-v43.bundle',
      cacheControl: 'public, max-age=31536000, immutable',
      gzip: true,
    });
  });

  it.each([
    '/bundles/',
    '/bundles/oncology-us-v0.bundle',
    '/bundles/oncology-us-v1.bundle/../../secret',
    '/bundles/../oncology-us.json',
    '/bundles/other-v1.bundle',
    '/bundles/oncology-us-v1.json',
    '/oncology-us.json',
  ])('refuses %s', (p) => {
    expect(resolveServePath(p)).toBeUndefined();
  });
});

describe('helpers', () => {
  it('numbers versions after the highest so far', () => {
    expect(nextVersion([])).toBe(1);
    expect(nextVersion([1, 3, 2])).toBe(4);
    expect(nextVersion([Number.NaN, 2.5, 7])).toBe(8);
  });

  it('compares sites by content, not key order', () => {
    const a = {
      facility: 'F',
      city: 'C',
      country: 'United States',
      lat: 1,
      lon: 2,
      status: 'RECRUITING',
    } as const;
    const b = {
      status: 'RECRUITING',
      lon: 2,
      lat: 1,
      country: 'United States',
      city: 'C',
      facility: 'F',
    } as const;
    expect(sitesEqual([a], [b])).toBe(true);
    expect(sitesEqual([a], [{ ...a, status: 'COMPLETED' }])).toBe(false);
  });
});
