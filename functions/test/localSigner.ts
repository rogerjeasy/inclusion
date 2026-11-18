// A local P-256 key standing in for Cloud KMS behind the same signer port (tests only).
import { generateKeyPairSync, sign } from 'node:crypto';
import type { ManifestSigner, PublishedKey } from '../src/bundle/sign.js';

export function localSigner(keyId = 'test-local-1') {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const signer: ManifestSigner = {
    keyId,
    sign: async (message) => sign('sha256', message, { key: privateKey, dsaEncoding: 'der' }),
  };
  const spki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const published: PublishedKey = { keyId, alg: 'ECDSA_P256_SHA256', spki };
  return {
    signer,
    spki,
    published,
    pem: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  };
}
