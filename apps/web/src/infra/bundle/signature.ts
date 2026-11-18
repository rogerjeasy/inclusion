// Signed trial bundle (TRI-11, packages/conformance/signing/README.md). buildBundle signs the
// manifest with an ECDSA P-256 / SHA-256 key held in Cloud KMS; the app embeds the public keys and
// refuses a manifest, and therefore a bundle, whose signature does not verify. The bundle bytes are
// then checked against the (now authenticated) manifest's length and SHA-256 as before.
import { manifestMessage, type BundleManifest } from '../../application';

export interface SigningKey {
  readonly keyId: string;
  readonly alg: 'ECDSA_P256_SHA256';
  /** SubjectPublicKeyInfo, DER, base64. */
  readonly spki: string;
}

/** Narrows a keys file ({ keys: [...] }); anything malformed is left out. */
export function parseKeys(json: unknown): SigningKey[] {
  const keys = (json as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys)) return [];
  return keys.filter(
    (k): k is SigningKey =>
      typeof k === 'object' &&
      k !== null &&
      typeof (k as SigningKey).keyId === 'string' &&
      (k as SigningKey).alg === 'ECDSA_P256_SHA256' &&
      typeof (k as SigningKey).spki === 'string',
  );
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * DER `SEQUENCE { INTEGER r, INTEGER s }` → the raw 64-byte `r || s` (IEEE P1363) that Web Crypto
 * verifies. Returns null for anything that is not a well-formed P-256 signature.
 */
export function derToP1363(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  let i = 0;
  const byte = (): number | null => (i < der.length ? (der[i++] as number) : null);
  const length = (): number | null => {
    const first = byte();
    if (first === null) return null;
    if (first < 0x80) return first;
    if (first !== 0x81) return null; // a P-256 signature is never longer than 255 bytes
    return byte();
  };
  if (byte() !== 0x30) return null;
  const seqLen = length();
  if (seqLen === null || i + seqLen !== der.length) return null;
  const out = new Uint8Array(new ArrayBuffer(64));
  for (const offset of [0, 32]) {
    if (byte() !== 0x02) return null;
    const len = length();
    if (len === null || len < 1 || len > 33 || i + len > der.length) return null;
    let int = der.subarray(i, i + len);
    i += len;
    // A leading zero only keeps a high bit from reading as negative.
    if (int.length === 33) {
      if (int[0] !== 0) return null;
      int = int.subarray(1);
    }
    out.set(int, offset + 32 - int.length);
  }
  return i === der.length ? out : null;
}

export type ManifestVerdict = 'VALID' | 'INVALID';

/** Verifies one manifest's signature against the given keys (unsigned or unknown key → INVALID). */
export async function verifyManifestSignature(
  manifest: BundleManifest,
  keys: readonly SigningKey[],
  subtle: SubtleCrypto = crypto.subtle,
): Promise<ManifestVerdict> {
  if (manifest.keyId === undefined || manifest.signature === undefined) return 'INVALID';
  const key = keys.find((k) => k.keyId === manifest.keyId);
  if (!key) return 'INVALID';
  try {
    const raw = derToP1363(fromBase64(manifest.signature));
    if (!raw) return 'INVALID';
    const publicKey = await subtle.importKey(
      'spki',
      fromBase64(key.spki),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      raw,
      new TextEncoder().encode(manifestMessage(manifest)),
    );
    return ok ? 'VALID' : 'INVALID';
  } catch {
    return 'INVALID';
  }
}

/**
 * The release policy (contract C1): with at least one production key, only a manifest signed by
 * one of them is accepted. With none (a development build before the KMS key exists), the
 * manifest is accepted unsigned and the bundle's SHA-256 check is the only integrity check.
 */
export function createManifestVerifier(
  keys: readonly SigningKey[],
  subtle?: SubtleCrypto,
): (manifest: BundleManifest) => Promise<boolean> {
  if (keys.length === 0) return async () => true;
  return async (m) => (await verifyManifestSignature(m, keys, subtle)) === 'VALID';
}
