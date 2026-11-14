import { describe, expect, it } from 'vitest';
import { isStale, parseInstalled, parseManifest, planSync } from './sync';

const MANIFEST = {
  scope: 'oncology-us',
  version: 3,
  path: '/bundles/oncology-us-v3.bundle',
  sha256: 'a'.repeat(64),
  bytes: 1200,
  gzipBytes: 300,
  trials: 2,
  schemaVersion: 'facts-onc-1',
  namedQuery: 'oncology-us-trials',
  builtAt: '2026-11-16T08:00:00.000Z',
};

describe('parseManifest', () => {
  it('accepts a well-formed manifest and drops unknown fields', () => {
    const m = parseManifest(MANIFEST);
    expect(m).toMatchObject({ version: 3, trials: 2, namedQuery: 'oncology-us-trials' });
    expect(m).not.toHaveProperty('gzipBytes');
  });

  it.each([
    ['another scope', { scope: 'other' }],
    ['a path outside /bundles', { path: 'https://evil.example/x.bundle' }],
    ['a path for another version', { path: '/bundles/oncology-us-v2.bundle' }],
    ['a bad hash', { sha256: 'xyz' }],
    ['version 0', { version: 0 }],
    ['a strange query name', { namedQuery: '../trials' }],
    ['no build time', { builtAt: 'yesterday' }],
  ])('rejects %s', (_, patch) => {
    expect(parseManifest({ ...MANIFEST, ...patch })).toBeUndefined();
  });

  it('rejects non-objects', () => {
    expect(parseManifest(null)).toBeUndefined();
    expect(parseManifest('x')).toBeUndefined();
  });
});

describe('planSync', () => {
  const m = parseManifest(MANIFEST);
  if (!m) throw new Error('fixture');
  const installed = {
    version: 3,
    sha256: m.sha256,
    trials: 2,
    namedQuery: m.namedQuery,
    builtAt: m.builtAt,
  };

  it('downloads on first use and when the manifest moves (forward or rollback)', () => {
    expect(planSync(undefined, m)).toBe('DOWNLOAD');
    expect(planSync({ ...installed, version: 2 }, m)).toBe('DOWNLOAD');
    expect(planSync({ ...installed, version: 4 }, m)).toBe('DOWNLOAD');
  });

  it('keeps the installed bundle when nothing changed', () => {
    expect(planSync(installed, m)).toBe('KEEP');
  });

  it('refuses a bundle built for another facts schema', () => {
    expect(planSync(undefined, { ...m, schemaVersion: 'facts-onc-2' })).toBe('REJECT_SCHEMA');
  });
});

describe('helpers', () => {
  it('flags bundles older than 21 days', () => {
    expect(isStale('2026-11-01T00:00:00Z', new Date('2026-11-20T00:00:00Z'))).toBe(false);
    expect(isStale('2026-10-01T00:00:00Z', new Date('2026-11-20T00:00:00Z'))).toBe(true);
    expect(isStale('nonsense', new Date())).toBe(true);
  });

  it('distrusts a malformed installed record', () => {
    expect(parseInstalled({ version: 'x' })).toBeUndefined();
    expect(parseInstalled(null)).toBeUndefined();
  });
});
