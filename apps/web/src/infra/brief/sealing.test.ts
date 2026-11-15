import { describe, expect, it } from 'vitest';
import { b64url, importKey, newKey, randomId, seal, unseal } from './sealing';

describe('brief sealing', () => {
  it('round-trips with the fragment key and binds the brief id', async () => {
    const { key, raw } = await newKey();
    const { ct, iv } = await seal(key, { hello: 'world' }, 'brief:abc');
    const k2 = await importKey(raw);
    expect(await unseal(k2, ct, iv, 'brief:abc')).toEqual({ hello: 'world' });
    await expect(unseal(k2, ct, iv, 'brief:other')).rejects.toBeDefined();
  });
  it('ids are 128-bit base64url', () => {
    const id = randomId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(b64url.decode(id)).toHaveLength(16);
  });
  it('rejects short keys', async () => {
    await expect(importKey('abc')).rejects.toThrow();
  });
});
