import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createIndexedDbVault } from './indexedDbVault';

describe('IndexedDB vault', () => {
  it('round-trips values and stores only ciphertext', async () => {
    const v = createIndexedDbVault('test-a');
    await v.set('facts', { her2: 'LOW' });
    expect(await v.get('facts')).toEqual({ her2: 'LOW' });
    const { openDB } = await import('idb');
    const raw = await (await openDB('inclusion-vault-test-a')).get('records', 'facts');
    expect(JSON.stringify(raw)).not.toContain('LOW');
    expect(raw.ct.byteLength).toBeGreaterThan(16);
  });

  it('keeps owners apart and wipes everything', async () => {
    const a = createIndexedDbVault('test-b');
    const b = createIndexedDbVault('test-c');
    await a.set('k', 1);
    expect(await b.get('k')).toBeUndefined();
    await a.wipe();
    expect(await a.get('k')).toBeUndefined();
  });

  it('a wipe from a second instance is not blocked by an open one', async () => {
    const open = createIndexedDbVault('test-d');
    await open.set('k', 1);
    const other = createIndexedDbVault('test-d');
    expect(await other.get('k')).toBe(1);
    // Must resolve: the first instance closes its connection when asked.
    await Promise.race([
      other.wipe(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('wipe blocked')), 2000)),
    ]);
    expect(await open.get('k')).toBeUndefined();
    await open.set('k', 2);
    expect(await open.get('k')).toBe(2);
  });
});
