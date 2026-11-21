// Hearth cryptography on Web Crypto (format hearth-1, byte-compatible with the Android and iOS
// adapters; checked by packages/conformance/hearth/crypto.json):
//   - device keys: ECDH P-256, public keys as the 65-byte uncompressed point (base64url);
//   - shared documents: AES-256-GCM under a circle key, 12-byte IV, AAD = the mailbox slot;
//   - boxes to one device: ephemeral ECDH P-256 → HKDF-SHA256(salt = ephemeral public key,
//     info = "hearth-box-v1") → AES-256-GCM; ct = ephemeral public key (65 bytes) ‖ ciphertext;
//   - pairing: mailbox id = SHA-256("hearth-pair-id:" + code)[0..16], key = HKDF(code);
//   - signatures: ECDSA P-256 / SHA-256, 64 bytes r‖s (a separate key from the ECDH one);
//   - SAS: SHA-256 of both devices' box and signing keys → six digits; document ids: HMAC-SHA256
//     under the alert key.
import type { DeviceKey, HearthCryptoPort, SealedBox } from '../../application';
import {
  BOX_INFO,
  keyIdMaterial,
  pairCodeFromBytes,
  pairIdMaterial,
  PAIR_KEY_INFO,
  PAIR_KEY_SALT,
  sasFromDigest,
  sasMaterial,
  type Sealed,
} from '../../domain';
import { b64url } from '../brief/sealing';

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
const EC = { name: 'ECDH', namedCurve: 'P-256' } as const;
const DSA = { name: 'ECDSA', namedCurve: 'P-256' } as const;

export function createHearthCrypto(crypto: Crypto = globalThis.crypto): HearthCryptoPort {
  const subtle = crypto.subtle;
  const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n)) as Bytes;
  const sha256 = async (data: Bytes): Promise<Bytes> =>
    new Uint8Array(await subtle.digest('SHA-256', data)) as Bytes;

  const aesKey = (raw: Bytes, usages: KeyUsage[]) =>
    subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, usages);
  const secret = (s: string): Bytes => {
    const b = b64url.decode(s);
    if (b.length !== 32) throw new Error('bad-key');
    return b;
  };
  const hkdf = async (ikm: Bytes, salt: Bytes, info: string): Promise<Bytes> => {
    const base = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(
      await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8(info) }, base, 256),
    ) as Bytes;
  };
  const gcmSeal = async (
    raw: Bytes,
    aad: string,
    value: unknown,
    prefix?: Bytes,
  ): Promise<SealedBox> => {
    const iv = random(12);
    const c = new Uint8Array(
      await subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: utf8(aad) },
        await aesKey(raw, ['encrypt']),
        utf8(JSON.stringify(value)),
      ),
    );
    const ct = prefix ? new Uint8Array([...prefix, ...c]) : c;
    return { ct: ct as Sealed<Uint8Array>, iv };
  };
  const gcmOpen = async (raw: Bytes, aad: string, ct: Bytes, iv: Bytes): Promise<unknown> => {
    const pt = await subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: utf8(aad) },
      await aesKey(raw, ['decrypt']),
      ct,
    );
    return JSON.parse(new TextDecoder().decode(pt)) as unknown;
  };
  const ecdh = async (priv: CryptoKey, pubRaw: Bytes): Promise<Bytes> => {
    const pub = await subtle.importKey('raw', pubRaw, EC, false, []);
    return new Uint8Array(
      await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256),
    ) as Bytes;
  };

  return {
    async newDeviceKey(): Promise<DeviceKey> {
      const kp = await subtle.generateKey(EC, true, ['deriveBits']);
      const sp = await subtle.generateKey(DSA, true, ['sign', 'verify']);
      const raw = async (k: CryptoKey) =>
        b64url.encode(new Uint8Array(await subtle.exportKey('raw', k)));
      return {
        pub: await raw(kp.publicKey),
        priv: await subtle.exportKey('jwk', kp.privateKey),
        sigPub: await raw(sp.publicKey),
        sigPriv: await subtle.exportKey('jwk', sp.privateKey),
      };
    },
    async sign(sigPriv, text) {
      const k = await subtle.importKey('jwk', sigPriv, DSA, false, ['sign']);
      return b64url.encode(
        new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, utf8(text))),
      );
    },
    async verify(sigPub, text, sig) {
      try {
        const k = await subtle.importKey('raw', b64url.decode(sigPub), DSA, false, ['verify']);
        const s = b64url.decode(sig);
        return (
          s.length === 64 &&
          (await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, s, utf8(text)))
        );
      } catch {
        return false;
      }
    },
    async keyId(pub) {
      return b64url.encode((await sha256(utf8(keyIdMaterial(pub)))).slice(0, 8));
    },
    newSecret: () => b64url.encode(random(32)),
    randomId: () => b64url.encode(random(16)),
    newPairCode: () => pairCodeFromBytes(random(10)),
    async pairKeys(code) {
      const pairId = b64url.encode((await sha256(utf8(pairIdMaterial(code)))).slice(0, 16));
      const key = b64url.encode(await hkdf(utf8(code), utf8(PAIR_KEY_SALT), PAIR_KEY_INFO));
      return { pairId, key };
    },
    async sas(pairId, owner, joiner) {
      return sasFromDigest(await sha256(utf8(sasMaterial(pairId, owner, joiner))));
    },
    async docId(alertKey, label) {
      const k = await subtle.importKey(
        'raw',
        secret(alertKey),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      );
      const mac = new Uint8Array(await subtle.sign('HMAC', k, utf8(label)));
      return b64url.encode(mac.slice(0, 16));
    },
    seal: (key, aad, value) => gcmSeal(secret(key), aad, value),
    open: (key, aad, box) => gcmOpen(secret(key), aad, box.ct as Bytes, box.iv as Bytes),
    async sealTo(pub, aad, value) {
      const eph = await subtle.generateKey(EC, true, ['deriveBits']);
      const ephPub = new Uint8Array(await subtle.exportKey('raw', eph.publicKey)) as Bytes;
      const z = await ecdh(eph.privateKey, b64url.decode(pub));
      return gcmSeal(await hkdf(z, ephPub, BOX_INFO), aad, value, ephPub);
    },
    async openWith(priv, aad, box) {
      const ct = box.ct as Bytes;
      if (ct.length < 65 + 16) throw new Error('short-box');
      const ephPub = ct.slice(0, 65);
      const key = await subtle.importKey('jwk', priv, EC, false, ['deriveBits']);
      const z = await ecdh(key, ephPub);
      return gcmOpen(await hkdf(z, ephPub, BOX_INFO), aad, ct.slice(65), box.iv as Bytes);
    },
  };
}
