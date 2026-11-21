// Hearth pairing: the pairing code, the labels it derives, and the short authentication string
// (SAS) both screens show. The hashing itself is done by the infra crypto adapter; these are the
// pure, conformance-checked parts (alphabet, normalization, the exact bytes that get hashed).

/** Crockford base32: no I, L, O or U, so a code read aloud or typed is hard to get wrong. */
export const PAIR_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 16 characters = 80 random bits; the code is good for PAIR_TTL_MINUTES only. */
export const PAIR_CODE_LENGTH = 16;
export const PAIR_TTL_MINUTES = 15;

/** Encodes 10 random bytes as a 16-character code. */
export function pairCodeFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 10) throw new Error('pair-code-bytes');
  let bits = 0;
  let acc = 0;
  let out = '';
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += PAIR_ALPHABET[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  return out;
}

/** What the person typed → the canonical code, or null when it cannot be one. */
export function normalizePairCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== PAIR_CODE_LENGTH) return null;
  for (const c of s) if (!PAIR_ALPHABET.includes(c)) return null;
  return s;
}

/** "K7Q29MXAB3ZD4WTC" → "K7Q2 9MXA B3ZD 4WTC". */
export const formatPairCode = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1 ');

/** The text hashed into the pairing mailbox id (SHA-256, first 16 bytes, base64url). */
export const pairIdMaterial = (code: string): string => `hearth-pair-id:${code}`;
/** HKDF-SHA256 inputs for the pairing key: ikm = the code, these salt and info. */
export const PAIR_KEY_SALT = 'hearth-pair-salt';
export const PAIR_KEY_INFO = 'hearth-pair-key-v1';

/** The device keys the SAS covers: each device's box (ECDH) and signing (ECDSA) public keys. */
export interface SasKeys {
  readonly pub: string;
  readonly sig: string;
}

/** The text hashed into the SAS: both devices' public keys, in a fixed order. */
export const sasMaterial = (pairId: string, owner: SasKeys, joiner: SasKeys): string =>
  `hearth-sas-v1:${pairId}:${owner.pub}:${owner.sig}:${joiner.pub}:${joiner.sig}`;

/** Six digits from a SHA-256 digest: big-endian uint32 of the first 4 bytes, mod 10^6. */
export function sasFromDigest(digest: Uint8Array): string {
  if (digest.length < 4) throw new Error('sas-digest');
  const n =
    (((digest[0] ?? 0) << 24) >>> 0) +
    ((digest[1] ?? 0) << 16) +
    ((digest[2] ?? 0) << 8) +
    (digest[3] ?? 0);
  const s = String(n % 1_000_000).padStart(6, '0');
  return `${s.slice(0, 3)} ${s.slice(3)}`;
}

/** The join link carries the code in the #fragment, which browsers never send to a server. */
export const joinFragment = (code: string): string => `#code=${code}`;

export function codeFromFragment(hash: string): string | null {
  const m = /(?:^#|&)code=([A-Za-z0-9-]+)/.exec(hash);
  return m?.[1] ? normalizePairCode(m[1]) : null;
}
