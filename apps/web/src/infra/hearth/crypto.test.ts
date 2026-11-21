// Hearth cryptography against the shared vectors: what Android and iOS seal, the web must open,
// and every derived value must match byte for byte.
import { loadHearth } from '@inclusion/conformance';
import type { Sealed } from '../../domain';
import { b64url } from '../brief/sealing';
import { createHearthCrypto } from './crypto';

const v = loadHearth('crypto') as {
  pairKeys: { code: string; pairId: string; key: string };
  keyId: { pub: string; keyId: string };
  sas: { pairId: string; ownerPub: string; joinerPub: string; sas: string };
  docId: { alertKey: string; label: string; docId: string };
  seal: { key: string; aad: string; ct: string; iv: string; plaintext: unknown };
  sealTo: {
    recipientPrivateJwk: JsonWebKey;
    aad: string;
    ct: string;
    iv: string;
    plaintext: unknown;
  };
};
const c = createHearthCrypto();
const box = (ct: string, iv: string) => ({
  ct: b64url.decode(ct) as Sealed<Uint8Array>,
  iv: b64url.decode(iv),
});

describe('Hearth crypto (conformance)', () => {
  it('derives the pairing mailbox and key from the code', async () => {
    expect(await c.pairKeys(v.pairKeys.code)).toEqual({
      pairId: v.pairKeys.pairId,
      key: v.pairKeys.key,
    });
  });
  it('key ids, SAS and document ids', async () => {
    expect(await c.keyId(v.keyId.pub)).toBe(v.keyId.keyId);
    expect(await c.sas(v.sas.pairId, v.sas.ownerPub, v.sas.joinerPub)).toBe(v.sas.sas);
    expect(await c.docId(v.docId.alertKey, v.docId.label)).toBe(v.docId.docId);
  });
  it('opens a shared-key box and a box sealed to a device', async () => {
    expect(await c.open(v.seal.key, v.seal.aad, box(v.seal.ct, v.seal.iv))).toEqual(
      v.seal.plaintext,
    );
    expect(
      await c.openWith(v.sealTo.recipientPrivateJwk, v.sealTo.aad, box(v.sealTo.ct, v.sealTo.iv)),
    ).toEqual(v.sealTo.plaintext);
  });
  it('a box opens only in its own slot', async () => {
    await expect(
      c.open(v.seal.key, 'hearth-doc:C:OTHER:1', box(v.seal.ct, v.seal.iv)),
    ).rejects.toBeDefined();
    await expect(
      c.openWith(v.sealTo.recipientPrivateJwk, 'hearth-inbox:X:Y', box(v.sealTo.ct, v.sealTo.iv)),
    ).rejects.toBeDefined();
  });
  it('round-trips with fresh keys, and another device cannot open it', async () => {
    const a = await c.newDeviceKey();
    const b = await c.newDeviceKey();
    expect(a.pub).toMatch(/^[A-Za-z0-9_-]{87}$/);
    const sealed = await c.sealTo(a.pub, 'aad', { hi: 1 });
    expect(sealed.ct.byteLength).toBeGreaterThan(65 + 16);
    expect(await c.openWith(a.priv, 'aad', sealed)).toEqual({ hi: 1 });
    await expect(c.openWith(b.priv, 'aad', sealed)).rejects.toBeDefined();
    expect(c.newPairCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{16}$/);
  });
});
