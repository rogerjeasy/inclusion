// Signed bundle manifest (TRI-11, packages/conformance/signing/README.md). buildBundle signs the
// canonical manifest message with an ECDSA P-256 / SHA-256 key held in Cloud KMS; the private key
// never leaves KMS. Apps embed the public keys (keys.json) and refuse a manifest whose signature
// does not verify. The signer is a port: KMS in production, a local test key in tests.
import { createHash, createPublicKey, verify } from 'node:crypto';
import type { BundleManifest } from './paths.js';

export const MANIFEST_MESSAGE_TAG = 'inclusion-bundle-manifest-1';
export const SIGNING_ALG = 'ECDSA_P256_SHA256';

/** The fields the signature covers, in contract order. */
export type SignedFields = Pick<
  BundleManifest,
  | 'scope'
  | 'version'
  | 'path'
  | 'sha256'
  | 'bytes'
  | 'trials'
  | 'schemaVersion'
  | 'namedQuery'
  | 'builtAt'
>;

/** The canonical message: UTF-8, one field per line, no trailing newline. */
export function manifestMessage(m: SignedFields): string {
  return [
    MANIFEST_MESSAGE_TAG,
    m.scope,
    String(m.version),
    m.path,
    m.sha256,
    String(m.bytes),
    String(m.trials),
    m.schemaVersion,
    m.namedQuery,
    m.builtAt,
  ].join('\n');
}

export interface ManifestSigner {
  /** The key ID clients look up in keys.json, e.g. `kms-p256-v1`. */
  readonly keyId: string;
  /** Signs the message (SHA-256 then ECDSA P-256); returns the DER-encoded signature. */
  sign(message: Buffer): Promise<Buffer>;
}

/** The manifest with `keyId` and `signature` (base64 DER) added. */
export async function signManifest<M extends SignedFields>(
  manifest: M,
  signer: ManifestSigner,
): Promise<M & { keyId: string; signature: string }> {
  const signature = await signer.sign(Buffer.from(manifestMessage(manifest), 'utf8'));
  return { ...manifest, keyId: signer.keyId, signature: signature.toString('base64') };
}

/** Verifies a DER signature over the message with an SPKI (base64 DER) public key. */
export function verifyManifest(m: SignedFields, signatureB64: string, spkiB64: string): boolean {
  try {
    const key = createPublicKey({
      key: Buffer.from(spkiB64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    return verify(
      'sha256',
      Buffer.from(manifestMessage(m), 'utf8'),
      { key, dsaEncoding: 'der' },
      Buffer.from(signatureB64, 'base64'),
    );
  } catch {
    return false;
  }
}

// ---------- Cloud KMS ----------

export const KMS_LOCATION = 'us-central1';
export const KMS_KEY_RING = 'inclusion';
export const KMS_KEY = 'bundle-manifest';
/** The key version buildBundle signs with. Rotation: add a version, export it to keys.json, ship the apps, then bump this. */
export const SIGNING_KEY_VERSION = 1;

export function keyVersionName(project: string, version = SIGNING_KEY_VERSION): string {
  return `projects/${project}/locations/${KMS_LOCATION}/keyRings/${KMS_KEY_RING}/cryptoKeys/${KMS_KEY}/cryptoKeyVersions/${version}`;
}

/** `kms-p256-v{N}` from a KMS key version resource name (contract C1). */
export function keyIdOf(versionName: string): string {
  const m = versionName.match(/\/cryptoKeyVersions\/([1-9][0-9]*)$/);
  if (m?.[1] === undefined) throw new Error('BAD_KEY_VERSION');
  return `kms-p256-v${m[1]}`;
}

/** CRC32C (Castagnoli), which KMS uses to check a request and its response arrived intact. */
export function crc32c(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0x82f63b78 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class SigningError extends Error {
  constructor(readonly code: 'KMS_HTTP' | 'KMS_INTEGRITY' | 'KMS_REPLY') {
    super(code);
    this.name = 'SigningError';
  }
}

/**
 * Cloud KMS `asymmetricSign` over REST: KMS receives only the SHA-256 digest of the message, and
 * the request and the signature are integrity-checked with CRC32C both ways.
 */
export function kmsSigner(deps: {
  readonly versionName: string;
  readonly accessToken: () => Promise<string>;
  readonly fetch: FetchLike;
}): ManifestSigner {
  return {
    keyId: keyIdOf(deps.versionName),
    async sign(message: Buffer): Promise<Buffer> {
      const digest = createHash('sha256').update(message).digest();
      const res = await deps.fetch(
        `https://cloudkms.googleapis.com/v1/${deps.versionName}:asymmetricSign`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${await deps.accessToken()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            digest: { sha256: digest.toString('base64') },
            digestCrc32c: String(crc32c(digest)),
          }),
        },
      );
      if (!res.ok) throw new SigningError('KMS_HTTP');
      const body = (await res.json()) as {
        name?: unknown;
        signature?: unknown;
        signatureCrc32c?: unknown;
        verifiedDigestCrc32c?: unknown;
      };
      if (typeof body.signature !== 'string' || body.name !== deps.versionName) {
        throw new SigningError('KMS_REPLY');
      }
      const signature = Buffer.from(body.signature, 'base64');
      if (
        body.verifiedDigestCrc32c !== true ||
        String(body.signatureCrc32c) !== String(crc32c(signature))
      ) {
        throw new SigningError('KMS_INTEGRITY');
      }
      return signature;
    },
  };
}

// ---------- keys.json ----------

/**
 * How a signed manifest stands against the public keys the apps embed (keys.json): VERIFIED, or
 * KEY_NOT_IN_APPS when the key is not exported yet (apps with keys reject it; dev builds fall back).
 * A signature that does not verify against a published key is never published (MISMATCH).
 */
export type SignatureCheck = 'VERIFIED' | 'KEY_NOT_IN_APPS' | 'MISMATCH';

export function checkSignature(
  m: SignedFields & { keyId: string; signature: string },
  published: readonly PublishedKey[],
): SignatureCheck {
  const key = published.find((k) => k.keyId === m.keyId);
  if (key === undefined) return 'KEY_NOT_IN_APPS';
  return verifyManifest(m, m.signature, key.spki) ? 'VERIFIED' : 'MISMATCH';
}

export interface PublishedKey {
  readonly keyId: string;
  readonly alg: typeof SIGNING_ALG;
  /** SubjectPublicKeyInfo, DER, base64. */
  readonly spki: string;
}

/** A keys.json entry from a KMS key version's PEM public key. */
export function keyEntryFromPem(versionName: string, pem: string): PublishedKey {
  const b64 = pem
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '');
  const der = Buffer.from(b64, 'base64');
  const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('NOT_P256');
  }
  return { keyId: keyIdOf(versionName), alg: SIGNING_ALG, spki: der.toString('base64') };
}

/** keys.json with `entry` added (or replacing the entry with the same keyId), sorted by keyId. */
export function mergeKeys(
  current: { keys: readonly PublishedKey[] },
  entry: PublishedKey,
): { keys: PublishedKey[] } {
  const keys = [...current.keys.filter((k) => k.keyId !== entry.keyId), entry];
  return { keys: keys.sort((a, b) => a.keyId.localeCompare(b.keyId, 'en', { numeric: true })) };
}
