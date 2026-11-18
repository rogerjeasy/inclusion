// PRV-09: each unlock is checked on the device. These tests sign real WebAuthn-shaped assertions
// with a P-256 key and check that only a fresh, user-verified, correctly signed one unlocks.
import { describe, expect, it, vi } from 'vitest';
import type { LockCredential } from '../../application';
import { b64url, checkAssertion, createWebAuthnLock, fromB64url, userVerified } from './webauthn';

const RP = 'app.example';
const ORIGIN = 'https://app.example';
const subtle = crypto.subtle;

/** IEEE P1363 r||s → DER, as authenticators return it. */
function toDer(raw: Uint8Array): Uint8Array {
  const int = (b: Uint8Array) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    const v = b.subarray(i);
    return (v[0] as number) & 0x80 ? [0x02, v.length + 1, 0, ...v] : [0x02, v.length, ...v];
  };
  const body = [...int(raw.subarray(0, 32)), ...int(raw.subarray(32))];
  return new Uint8Array([0x30, body.length, ...body]);
}

async function setup() {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const cred: LockCredential = {
    credentialId: b64url(new Uint8Array([1, 2, 3, 4])),
    publicKey: b64url(await subtle.exportKey('spki', pair.publicKey)),
    alg: -7,
    createdAt: '2026-11-15T10:00:00.000Z',
  };
  const assertion = async (
    challenge: Uint8Array,
    o: { flags?: number; origin?: string; type?: string; rp?: string } = {},
  ) => {
    const rpHash = new Uint8Array(
      await subtle.digest('SHA-256', new TextEncoder().encode(o.rp ?? RP)),
    );
    const authenticatorData = new Uint8Array([...rpHash, o.flags ?? 0x05, 0, 0, 0, 1]);
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({
        type: o.type ?? 'webauthn.get',
        challenge: b64url(challenge),
        origin: o.origin ?? ORIGIN,
      }),
    );
    const clientHash = new Uint8Array(await subtle.digest('SHA-256', clientDataJSON));
    const raw = new Uint8Array(
      await subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.privateKey,
        new Uint8Array([...authenticatorData, ...clientHash]),
      ),
    );
    return {
      authenticatorData: authenticatorData.buffer as ArrayBuffer,
      clientDataJSON: clientDataJSON.buffer as ArrayBuffer,
      signature: toDer(raw).buffer as ArrayBuffer,
    };
  };
  return { cred, assertion };
}

const deps = { subtle, origin: ORIGIN, rpId: RP };

describe('unlock check (PRV-09)', () => {
  it('accepts a fresh, user-verified assertion signed by the enrolled key', async () => {
    const { cred, assertion } = await setup();
    const challenge = new Uint8Array(32).fill(7);
    expect(await checkAssertion(cred, challenge, await assertion(challenge), deps)).toBe(true);
  });

  it('rejects a replayed challenge, another site, a missing fingerprint/PIN, or a bad signature', async () => {
    const { cred, assertion } = await setup();
    const challenge = new Uint8Array(32).fill(7);
    const other = new Uint8Array(32).fill(8);
    expect(await checkAssertion(cred, other, await assertion(challenge), deps)).toBe(false);
    expect(
      await checkAssertion(
        cred,
        challenge,
        await assertion(challenge, { origin: 'https://evil' }),
        deps,
      ),
    ).toBe(false);
    expect(
      await checkAssertion(
        cred,
        challenge,
        await assertion(challenge, { rp: 'evil.example' }),
        deps,
      ),
    ).toBe(false);
    expect(
      await checkAssertion(cred, challenge, await assertion(challenge, { flags: 0x01 }), deps),
    ).toBe(false);
    expect(
      await checkAssertion(
        cred,
        challenge,
        await assertion(challenge, { type: 'webauthn.create' }),
        deps,
      ),
    ).toBe(false);
    const good = await assertion(challenge);
    const sig = new Uint8Array(good.signature.slice(0));
    sig[sig.length - 1] = (sig[sig.length - 1] as number) ^ 1;
    expect(await checkAssertion(cred, challenge, { ...good, signature: sig.buffer }, deps)).toBe(
      false,
    );
  });

  it('reads the user-present and user-verified flags', () => {
    const data = (flags: number) => new Uint8Array([...new Uint8Array(32), flags, 0, 0, 0, 0]);
    expect(userVerified(data(0x05))).toBe(true);
    expect(userVerified(data(0x45))).toBe(true);
    expect(userVerified(data(0x01))).toBe(false);
    expect(userVerified(data(0x04))).toBe(false);
  });
});

describe('WebAuthn lock adapter', () => {
  it('reports support from the platform authenticator', async () => {
    const base = {
      random: (n: number) => new Uint8Array(new ArrayBuffer(n)),
      subtle,
      rpId: RP,
      origin: ORIGIN,
    };
    expect(
      await createWebAuthnLock({
        ...base,
        credentials: undefined,
        platformAvailable: async () => true,
      }).support(),
    ).toBe('unsupported');
    const credentials = { create: vi.fn(), get: vi.fn() } as unknown as CredentialsContainer;
    expect(
      await createWebAuthnLock({
        ...base,
        credentials,
        platformAvailable: async () => false,
      }).support(),
    ).toBe('no-platform-authenticator');
    expect(
      await createWebAuthnLock({
        ...base,
        credentials,
        platformAvailable: async () => true,
      }).support(),
    ).toBe('available');
  });

  it('asks for a platform passkey with user verification, and unlocks only with its own credential', async () => {
    const { cred, assertion } = await setup();
    let issued = new Uint8Array();
    const credentials = {
      create: vi.fn(async (o: CredentialCreationOptions) => {
        expect(o.publicKey?.authenticatorSelection).toMatchObject({
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        });
        return {
          rawId: fromB64url(cred.credentialId).buffer,
          response: {
            getPublicKey: () => fromB64url(cred.publicKey).buffer,
            getPublicKeyAlgorithm: () => -7,
          },
        };
      }),
      get: vi.fn(async (o: CredentialRequestOptions) => {
        issued = new Uint8Array(o.publicKey?.challenge as ArrayBuffer);
        return { rawId: fromB64url(cred.credentialId).buffer, response: await assertion(issued) };
      }),
    } as unknown as CredentialsContainer;
    let n = 0;
    const lock = createWebAuthnLock({
      credentials,
      platformAvailable: async () => true,
      random: (len) => new Uint8Array(new ArrayBuffer(len)).fill(++n),
      subtle,
      rpId: RP,
      origin: ORIGIN,
    });
    const enrolled = await lock.enroll('Inclusion lock');
    expect(enrolled).toMatchObject({
      credentialId: cred.credentialId,
      publicKey: cred.publicKey,
      alg: -7,
    });
    expect(await lock.verify(cred)).toBe(true);
    expect(await lock.verify({ ...cred, credentialId: b64url(new Uint8Array([9])) })).toBe(false);
  });
});
