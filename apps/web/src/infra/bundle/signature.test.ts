// TRI-11 conformance: the shared signing vectors (packages/conformance/signing) must verify exactly
// as on Android and iOS: the valid vector is accepted and every other one is rejected.
import productionKeys from '@inclusion/conformance/signing/keys.json';
import testKeys from '@inclusion/conformance/signing/test-keys.json';
import vectors from '@inclusion/conformance/signing/vectors.json';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../application';
import { createManifestVerifier, derToP1363, verifyManifestSignature } from './signature';
import { assertReleaseKeys, parseKeys, SigningKeysError, type SigningKey } from './signingKeys';

const KEYS = parseKeys(testKeys);

describe('signed manifest vectors (TRI-11)', () => {
  it('has the test key and vectors of both kinds', () => {
    expect(KEYS.map((k) => k.keyId)).toEqual(['test-p256-1']);
    expect(new Set(vectors.vectors.map((v) => v.expect))).toEqual(new Set(['valid', 'invalid']));
  });

  for (const v of vectors.vectors) {
    it(`${v.name}: ${v.expect}`, async () => {
      const m = parseManifest(v.manifest);
      const verdict = m ? await verifyManifestSignature(m, KEYS) : 'INVALID';
      expect(verdict).toBe(v.expect === 'valid' ? 'VALID' : 'INVALID');
      // The release policy agrees: with a key present, only the valid vector passes.
      expect(m ? await createManifestVerifier(KEYS)(m) : false).toBe(v.expect === 'valid');
    });
  }
});

describe('verification policy', () => {
  const valid = parseManifest(vectors.vectors.find((v) => v.expect === 'valid')?.manifest);

  it('never trusts the test key in a build: production keys come from keys.json only', () => {
    expect(parseKeys(productionKeys).some((k) => k.keyId.startsWith('test-'))).toBe(false);
  });

  it('fails closed without a key unless the development flag is set', async () => {
    expect(valid).toBeDefined();
    if (!valid) return;
    const unsigned = { ...valid };
    delete unsigned.keyId;
    delete unsigned.signature;
    expect(await createManifestVerifier([])(valid)).toBe(false);
    expect(await createManifestVerifier([])(unsigned)).toBe(false);
    expect(await createManifestVerifier([], { allowUnsigned: true })(unsigned)).toBe(true);
    expect(await createManifestVerifier(KEYS, { allowUnsigned: true })(unsigned)).toBe(false);
  });

  it('rejects a good signature checked against a different key with the same ID', async () => {
    if (!valid) return;
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ]);
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
    const other: SigningKey = {
      keyId: 'test-p256-1',
      alg: 'ECDSA_P256_SHA256',
      spki: btoa(String.fromCharCode(...spki)),
    };
    expect(await verifyManifestSignature(valid, [other])).toBe('INVALID');
  });

  it('treats a malformed keys file or key entry as an error, never dropping it', () => {
    const spki = KEYS[0]?.spki ?? '';
    expect(() => parseKeys(null)).toThrow(SigningKeysError);
    expect(() => parseKeys({ keys: [{ keyId: 'x' }] })).toThrow(SigningKeysError);
    expect(() => parseKeys({ keys: [{ keyId: 'y', alg: 'RSA', spki }] })).toThrow(SigningKeysError);
    expect(() =>
      parseKeys({ keys: [{ keyId: 'z', alg: 'ECDSA_P256_SHA256', spki: '!' }] }),
    ).toThrow(SigningKeysError);
    const k = { keyId: 'kms-p256-v1', alg: 'ECDSA_P256_SHA256', spki };
    expect(() => parseKeys({ keys: [k, k] })).toThrow(SigningKeysError);
    expect(parseKeys({ keys: [k] })).toEqual([k]);
  });

  it('a release build needs at least one production key and no test key', () => {
    expect(() => assertReleaseKeys({ keys: [] })).toThrow(/empty/);
    expect(() => assertReleaseKeys(testKeys)).toThrow(/test key/);
    const k = { keyId: 'kms-p256-v1', alg: 'ECDSA_P256_SHA256', spki: KEYS[0]?.spki ?? '' };
    expect(assertReleaseKeys({ keys: [k] })).toEqual([k]);
  });
});

describe('derToP1363', () => {
  it('converts DER integers with and without a leading zero to 64 raw bytes', () => {
    const r = new Uint8Array(32).fill(0x11);
    const s = new Uint8Array([0x00, 0x80, ...new Uint8Array(31).fill(0x22)]);
    const der = new Uint8Array([0x30, 2 + 32 + 2 + 33, 0x02, 32, ...r, 0x02, 33, ...s]);
    const raw = derToP1363(der);
    expect(raw?.length).toBe(64);
    expect(raw?.slice(0, 32)).toEqual(r);
    expect(raw?.slice(32)).toEqual(s.slice(1));
  });

  it('pads short integers on the left', () => {
    const raw = derToP1363(new Uint8Array([0x30, 6, 0x02, 1, 0x05, 0x02, 1, 0x07]));
    expect(raw?.[31]).toBe(5);
    expect(raw?.[63]).toBe(7);
    expect(raw?.slice(0, 31).every((b) => b === 0)).toBe(true);
  });

  it('rejects anything that is not a signature', () => {
    expect(derToP1363(new Uint8Array([]))).toBeNull();
    expect(derToP1363(new Uint8Array([0x31, 0]))).toBeNull();
    expect(derToP1363(new Uint8Array([0x30, 3, 0x02, 1, 1]))).toBeNull();
    expect(derToP1363(new Uint8Array([0x30, 6, 0x02, 1, 1, 0x02, 1, 1, 9]))).toBeNull();
  });
});
