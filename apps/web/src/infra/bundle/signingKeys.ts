// The bundle signing keys file (TRI-11, packages/conformance/signing/keys.json). Dependency-free,
// so vite.config.ts can run the same check at build time: a release build with no key, or with a
// key entry that does not parse, fails to build (fail closed, contract C1).

export interface SigningKey {
  readonly keyId: string;
  readonly alg: 'ECDSA_P256_SHA256';
  /** SubjectPublicKeyInfo, DER, base64. */
  readonly spki: string;
}

export class SigningKeysError extends Error {
  override readonly name = 'SigningKeysError';
}

const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/;
const BASE64 = /^[A-Za-z0-9+/]{40,400}={0,2}$/;

/** Parses a keys file ({ keys: [...] }). Any malformed entry is an error, never dropped. */
export function parseKeys(json: unknown): SigningKey[] {
  const keys = (json as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys)) throw new SigningKeysError('keys file has no "keys" array');
  const seen = new Set<string>();
  return keys.map((k, i) => {
    const e = (k ?? {}) as Record<string, unknown>;
    if (typeof e.keyId !== 'string' || !KEY_ID.test(e.keyId))
      throw new SigningKeysError(`key ${i}: bad keyId`);
    if (e.alg !== 'ECDSA_P256_SHA256') throw new SigningKeysError(`key ${i}: unsupported alg`);
    if (typeof e.spki !== 'string' || !BASE64.test(e.spki))
      throw new SigningKeysError(`key ${i}: bad spki`);
    if (seen.has(e.keyId)) throw new SigningKeysError(`key ${i}: duplicate keyId`);
    seen.add(e.keyId);
    return { keyId: e.keyId, alg: e.alg, spki: e.spki };
  });
}

/** The release-build assertion: at least one production key, every entry well formed. */
export function assertReleaseKeys(json: unknown): SigningKey[] {
  const keys = parseKeys(json);
  if (keys.length === 0)
    throw new SigningKeysError(
      'packages/conformance/signing/keys.json is empty: a release build must embed the bundle signing key',
    );
  if (keys.some((k) => k.keyId.startsWith('test-')))
    throw new SigningKeysError('a test key must never be trusted in a release build');
  return keys;
}
