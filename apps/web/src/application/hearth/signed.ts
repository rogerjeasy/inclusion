// Signed messages inside Hearth ciphertexts (format hearth-1). Every message a device writes is
// `{ m, s }`: the exact JSON text and its writer's ECDSA P-256 signature over the mailbox slot and
// that text. Encryption says "a member wrote this"; the signature says WHICH member, and readers
// check it against the owner-signed roster (or the owner key pinned at pairing).
import { parseJson, parseSigned, signingInput, type Signed } from '../../domain';
import type { CircleDeps } from './circle';
import type { DeviceKey, SealedBox } from './ports';

const signedOf = async (deps: CircleDeps, device: DeviceKey, aad: string, value: unknown) => {
  const m = JSON.stringify(value);
  return { m, s: await deps.crypto.sign(device.sigPriv, signingInput(aad, m)) };
};

/** Signs with this device's key, then seals with a shared key. */
export async function sealSigned(
  deps: CircleDeps,
  device: DeviceKey,
  key: string,
  aad: string,
  value: unknown,
): Promise<SealedBox> {
  return deps.crypto.seal(key, aad, await signedOf(deps, device, aad, value));
}

/** Signs with this device's key, then seals to one recipient's public key. */
export async function sealSignedTo(
  deps: CircleDeps,
  device: DeviceKey,
  pub: string,
  aad: string,
  value: unknown,
): Promise<SealedBox> {
  return deps.crypto.sealTo(pub, aad, await signedOf(deps, device, aad, value));
}

/** Decrypts with a shared key; the signature is not checked yet. Null if it isn't ours. */
export async function openSigned(
  deps: CircleDeps,
  key: string,
  aad: string,
  box: SealedBox,
): Promise<Signed | null> {
  try {
    return parseSigned(await deps.crypto.open(key, aad, box));
  } catch {
    return null;
  }
}

export async function openSignedWith(
  deps: CircleDeps,
  priv: JsonWebKey,
  aad: string,
  box: SealedBox,
): Promise<Signed | null> {
  try {
    return parseSigned(await deps.crypto.openWith(priv, aad, box));
  } catch {
    return null;
  }
}

/** The message, only if `sigPub` signed it for this slot; otherwise undefined (fail closed). */
export async function verified(
  deps: CircleDeps,
  signed: Signed,
  aad: string,
  sigPub: string | undefined,
): Promise<unknown> {
  if (!sigPub) return undefined;
  const ok = await deps.crypto.verify(sigPub, signingInput(aad, signed.m), signed.s);
  return ok ? parseJson(signed.m) : undefined;
}
