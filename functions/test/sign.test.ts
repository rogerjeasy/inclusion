import { createHash, generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  crc32c,
  keyEntryFromPem,
  keyIdOf,
  keyVersionName,
  kmsSigner,
  manifestMessage,
  mergeKeys,
  signManifest,
  SigningError,
  verifyManifest,
  type FetchLike,
  type ManifestSigner,
  type PublishedKey,
  type SignedFields,
} from '../src/bundle/sign.js';

const read = (p: string) =>
  JSON.parse(
    readFileSync(new URL(`../../packages/conformance/signing/${p}`, import.meta.url), 'utf8'),
  );
const testKeys = read('test-keys.json') as { keys: PublishedKey[] };
const vectors = read('vectors.json') as {
  vectors: {
    name: string;
    manifest: SignedFields & { keyId?: string; signature?: string };
    expect: string;
  }[];
};

/** The contract's acceptance rule, as every client implements it. */
function accepts(m: SignedFields & { keyId?: string; signature?: string }, keys: PublishedKey[]) {
  const key = keys.find((k) => k.keyId === m.keyId);
  return key !== undefined && m.signature !== undefined && verifyManifest(m, m.signature, key.spki);
}

/** A local P-256 key standing in for Cloud KMS through the same port. */
function localSigner(keyId = 'test-local-1') {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const signer: ManifestSigner = {
    keyId,
    sign: async (message) => nodeSign('sha256', message, { key: privateKey, dsaEncoding: 'der' }),
  };
  const spki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  return { signer, spki, pem: publicKey.export({ format: 'pem', type: 'spki' }).toString() };
}

const MANIFEST = {
  scope: 'oncology-us',
  version: 9,
  path: '/bundles/oncology-us-v9.bundle',
  sha256: 'ab'.repeat(32),
  bytes: 4096,
  gzipBytes: 1024,
  trials: 485,
  schemaVersion: 'facts-onc-1',
  namedQuery: 'oncology-us-trials',
  builtAt: '2026-11-18T03:00:00.000Z',
};

describe('manifestMessage', () => {
  it('is the contract message: ten lines, trials after bytes, no trailing newline', () => {
    expect(manifestMessage(MANIFEST)).toBe(
      [
        'inclusion-bundle-manifest-1',
        'oncology-us',
        '9',
        '/bundles/oncology-us-v9.bundle',
        'ab'.repeat(32),
        '4096',
        '485',
        'facts-onc-1',
        'oncology-us-trials',
        '2026-11-18T03:00:00.000Z',
      ].join('\n'),
    );
  });

  it.each(vectors.vectors.map((v) => [v.name, v] as const))(
    'shared vector %s verifies exactly as expected',
    (_name, v) => {
      expect(accepts(v.manifest, testKeys.keys)).toBe(v.expect === 'valid');
    },
  );
});

describe('signManifest', () => {
  it('adds keyId and a base64 DER signature that verifies with the public key', async () => {
    const { signer, spki } = localSigner();
    const signed = await signManifest(MANIFEST, signer);
    expect(signed.keyId).toBe('test-local-1');
    expect(Buffer.from(signed.signature, 'base64')[0]).toBe(0x30); // DER SEQUENCE
    expect(accepts(signed, [{ keyId: 'test-local-1', alg: 'ECDSA_P256_SHA256', spki }])).toBe(true);
    // Any covered field changed: rejected.
    expect(verifyManifest({ ...signed, trials: 486 }, signed.signature, spki)).toBe(false);
    expect(verifyManifest({ ...signed, path: '/bundles/x' }, signed.signature, spki)).toBe(false);
  });
});

describe('kmsSigner', () => {
  const name = keyVersionName('demo-inclusion');

  it('names the key version and derives the contract key ID from it', () => {
    expect(name).toBe(
      'projects/demo-inclusion/locations/us-central1/keyRings/inclusion/cryptoKeys/bundle-manifest/cryptoKeyVersions/1',
    );
    expect(keyIdOf(name)).toBe('kms-p256-v1');
    expect(keyIdOf(keyVersionName('p', 12))).toBe('kms-p256-v12');
    expect(() => keyIdOf('projects/p/keys/x')).toThrow('BAD_KEY_VERSION');
  });

  it('computes CRC32C (Castagnoli)', () => {
    expect(crc32c(Buffer.from('123456789'))).toBe(0xe3069283);
    expect(crc32c(Buffer.alloc(0))).toBe(0);
  });

  /**
   * A fake KMS answering with a DER signature and the CRC32C fields KMS returns. It checks the
   * request and the integrity handling; the signature maths is covered by signManifest above.
   */
  function fakeKms(over: Record<string, unknown> = {}, ok = true) {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const requests: { url: string; body: Record<string, unknown>; auth: string }[] = [];
    const fetch: FetchLike = async (url, init) => {
      const body = JSON.parse(init.body ?? '{}') as { digest: { sha256: string } };
      requests.push({ url, body, auth: init.headers.Authorization ?? '' });
      const digest = Buffer.from(body.digest.sha256, 'base64');
      const sig = nodeSign('sha256', digest, { key: privateKey, dsaEncoding: 'der' });
      return {
        ok,
        status: ok ? 200 : 403,
        json: async () => ({
          name,
          signature: sig.toString('base64'),
          signatureCrc32c: String(crc32c(sig)),
          verifiedDigestCrc32c: true,
          ...over,
        }),
      };
    };
    return { fetch, requests };
  }

  it('sends only the SHA-256 digest with its CRC32C, with the access token', async () => {
    const kms = fakeKms();
    const signer = kmsSigner({
      versionName: name,
      accessToken: async () => 'tok',
      fetch: kms.fetch,
    });
    const message = Buffer.from(manifestMessage(MANIFEST), 'utf8');
    const sig = await signer.sign(message);
    const digest = createHash('sha256').update(message).digest();
    expect(kms.requests).toEqual([
      {
        url: `https://cloudkms.googleapis.com/v1/${name}:asymmetricSign`,
        auth: 'Bearer tok',
        body: {
          digest: { sha256: digest.toString('base64') },
          digestCrc32c: String(crc32c(digest)),
        },
      },
    ]);
    expect(sig[0]).toBe(0x30);
  });

  it('rejects an HTTP error, a reply for another key, or a corrupted signature', async () => {
    const signer = (over: Record<string, unknown>, ok = true) =>
      kmsSigner({
        versionName: name,
        accessToken: async () => 't',
        fetch: fakeKms(over, ok).fetch,
      });
    const msg = Buffer.from('m');
    await expect(signer({}, false).sign(msg)).rejects.toEqual(new SigningError('KMS_HTTP'));
    await expect(signer({ name: 'other' }).sign(msg)).rejects.toEqual(
      new SigningError('KMS_REPLY'),
    );
    await expect(signer({ signatureCrc32c: '1' }).sign(msg)).rejects.toEqual(
      new SigningError('KMS_INTEGRITY'),
    );
    await expect(signer({ verifiedDigestCrc32c: false }).sign(msg)).rejects.toEqual(
      new SigningError('KMS_INTEGRITY'),
    );
  });
});

describe('keys.json', () => {
  it('turns a KMS PEM public key into a contract entry and merges it by keyId', () => {
    const { pem, spki } = localSigner();
    const entry = keyEntryFromPem(keyVersionName('p', 2), pem);
    expect(entry).toEqual({ keyId: 'kms-p256-v2', alg: 'ECDSA_P256_SHA256', spki });
    const v1 = { ...entry, keyId: 'kms-p256-v1' };
    const v10 = { ...entry, keyId: 'kms-p256-v10' };
    expect(mergeKeys({ keys: [v10, v1] }, entry).keys.map((k) => k.keyId)).toEqual([
      'kms-p256-v1',
      'kms-p256-v2',
      'kms-p256-v10',
    ]);
    expect(mergeKeys({ keys: [entry] }, entry).keys).toHaveLength(1);
  });

  it('refuses a key that is not P-256', () => {
    const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-384' });
    const pem = publicKey.export({ format: 'pem', type: 'spki' }).toString();
    expect(() => keyEntryFromPem(keyVersionName('p'), pem)).toThrow('NOT_P256');
  });
});
