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
});
