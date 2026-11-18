// App lock (PRV-09) with the device's platform authenticator (WebAuthn: Touch ID, Windows Hello,
// Android fingerprint, or the device PIN). There is no server: the passkey is created only to
// lock this workspace, and each unlock is checked on the device: the signed challenge must be the
// one just issued, for this site, with "user verified" set, and the signature must verify against
// the public key saved at enrolment. The vault key itself stays a non-extractable AES-GCM key.
import type { LockCredential, LockPort, LockSupport } from '../../application';
import { derToP1363 } from '../bundle/signature';

const TIMEOUT_MS = 60_000;

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface WebAuthnDeps {
  readonly credentials: CredentialsContainer | undefined;
  readonly platformAvailable: () => Promise<boolean>;
  readonly random: (n: number) => Uint8Array<ArrayBuffer>;
  readonly subtle: SubtleCrypto;
  readonly rpId: string;
  readonly origin: string;
}

function browserDeps(): WebAuthnDeps {
  const pkc = (globalThis as { PublicKeyCredential?: typeof PublicKeyCredential })
    .PublicKeyCredential;
  return {
    credentials: typeof navigator !== 'undefined' ? navigator.credentials : undefined,
    platformAvailable: async () =>
      pkc?.isUserVerifyingPlatformAuthenticatorAvailable
        ? pkc.isUserVerifyingPlatformAuthenticatorAvailable()
        : false,
    random: (n) => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n))),
    subtle: crypto.subtle,
    rpId: location.hostname,
    origin: location.origin,
  };
}

/** The authenticator data's flags byte: user present (0x01) and user verified (0x04). */
export function userVerified(authenticatorData: Uint8Array): boolean {
  const flags = authenticatorData[32];
  return flags !== undefined && (flags & 0x05) === 0x05;
}

/** Checks a WebAuthn assertion on the device: challenge, origin, type, UV flag and signature. */
export async function checkAssertion(
  cred: LockCredential,
  challenge: Uint8Array,
  response: { clientDataJSON: ArrayBuffer; authenticatorData: ArrayBuffer; signature: ArrayBuffer },
  deps: Pick<WebAuthnDeps, 'subtle' | 'origin' | 'rpId'>,
): Promise<boolean> {
  try {
    const client = JSON.parse(new TextDecoder().decode(response.clientDataJSON)) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };
    if (client.type !== 'webauthn.get' || client.challenge !== b64url(challenge)) return false;
    if (client.origin !== deps.origin) return false;
    const auth = new Uint8Array(response.authenticatorData);
    const rpHash = new Uint8Array(
      await deps.subtle.digest('SHA-256', new TextEncoder().encode(deps.rpId)),
    );
    if (rpHash.some((b, i) => auth[i] !== b) || !userVerified(auth)) return false;
    const clientHash = new Uint8Array(await deps.subtle.digest('SHA-256', response.clientDataJSON));
    const signed = new Uint8Array(new ArrayBuffer(auth.length + clientHash.length));
    signed.set(auth);
    signed.set(clientHash, auth.length);
    if (cred.alg === -7) {
      const key = await deps.subtle.importKey(
        'spki',
        fromB64url(cred.publicKey),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      );
      const raw = derToP1363(new Uint8Array(response.signature));
      return (
        raw !== null &&
        (await deps.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, signed))
      );
    }
    const key = await deps.subtle.importKey(
      'spki',
      fromB64url(cred.publicKey),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    return await deps.subtle.verify('RSASSA-PKCS1-v1_5', key, response.signature, signed);
  } catch {
    return false;
  }
}

export function createWebAuthnLock(deps: WebAuthnDeps = browserDeps()): LockPort {
  return {
    async support(): Promise<LockSupport> {
      if (!deps.credentials || typeof deps.credentials.create !== 'function') return 'unsupported';
      try {
        return (await deps.platformAvailable()) ? 'available' : 'no-platform-authenticator';
      } catch {
        return 'no-platform-authenticator';
      }
    },
    async enroll(label) {
      if (!deps.credentials) return null;
      try {
        const created = (await deps.credentials.create({
          publicKey: {
            rp: { name: 'Inclusion', id: deps.rpId },
            user: { id: deps.random(16), name: 'inclusion-lock', displayName: label },
            challenge: deps.random(32),
            pubKeyCredParams: [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 },
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'required',
              residentKey: 'discouraged',
            },
            attestation: 'none',
            timeout: TIMEOUT_MS,
          },
        })) as PublicKeyCredential | null;
        const response = created?.response as AuthenticatorAttestationResponse | undefined;
        const spki = response?.getPublicKey?.();
        const alg = response?.getPublicKeyAlgorithm?.();
        if (!created || !spki || (alg !== -7 && alg !== -257)) return null;
        return {
          credentialId: b64url(created.rawId),
          publicKey: b64url(spki),
          alg,
          createdAt: new Date().toISOString(),
        };
      } catch {
        return null; // cancelled, timed out, or not allowed
      }
    },
    async verify(cred) {
      if (!deps.credentials) return false;
      const challenge = deps.random(32);
      try {
        const got = (await deps.credentials.get({
          publicKey: {
            challenge,
            rpId: deps.rpId,
            allowCredentials: [
              { type: 'public-key', id: fromB64url(cred.credentialId), transports: ['internal'] },
            ],
            userVerification: 'required',
            timeout: TIMEOUT_MS,
          },
        })) as PublicKeyCredential | null;
        const r = got?.response as AuthenticatorAssertionResponse | undefined;
        if (!got || !r || b64url(got.rawId) !== cred.credentialId) return false;
        return await checkAssertion(cred, challenge, r, deps);
      } catch {
        return false;
      }
    },
  };
}

export { b64url, fromB64url };
