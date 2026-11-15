// AES-GCM sealing for the brief relay (CARE-02, ADR-08). The 256-bit key is generated on the
// patient's device and only ever travels in the link's #fragment, which browsers never send to a
// server. Firestore stores { ct, iv } and nothing readable.

export const b64url = {
  encode(bytes: Uint8Array): string {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(s: string): Uint8Array<ArrayBuffer> {
    const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
  },
};

export const randomId = (crypto: Crypto = globalThis.crypto): string =>
  b64url.encode(crypto.getRandomValues(new Uint8Array(16)));

export async function newKey(
  crypto: Crypto = globalThis.crypto,
): Promise<{ key: CryptoKey; raw: string }> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  return { key, raw: b64url.encode(raw) };
}

export async function importKey(
  raw: string,
  crypto: Crypto = globalThis.crypto,
): Promise<CryptoKey> {
  const bytes = b64url.decode(raw);
  if (bytes.length !== 32) throw new Error('bad-key');
  return crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function seal(
  key: CryptoKey,
  value: unknown,
  aad: string,
  crypto: Crypto = globalThis.crypto,
) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
      key,
      new TextEncoder().encode(JSON.stringify(value)),
    ),
  );
  return { ct, iv };
}

export async function unseal(
  key: CryptoKey,
  ct: Uint8Array<ArrayBuffer>,
  iv: Uint8Array<ArrayBuffer>,
  aad: string,
  crypto: Crypto = globalThis.crypto,
): Promise<unknown> {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
    key,
    ct,
  );
  return JSON.parse(new TextDecoder().decode(pt)) as unknown;
}
