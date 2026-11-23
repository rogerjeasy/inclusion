// The push-auth formats against the shared vectors (packages/conformance/hearth/push.json), which
// the hearthPing function and the Android and iOS adapters check too.
import { loadHearth } from '@inclusion/conformance';
import { createHearthCrypto } from '../hearth/crypto';
import { pushAuthCrypto } from './firestorePush';

const V = loadHearth('push') as {
  alertKey: string;
  pushAuthKey: string;
  slotLabel: string;
  slot: string;
  registration: { token: string; tokenHash: string; ts: number; mac: string };
  pings: { pingId: string; ts: number; mac: string }[];
};

describe('Hearth push formats', () => {
  const c = pushAuthCrypto();

  it('derives the circle push-auth key from the alert key (HKDF-SHA256)', async () => {
    expect(await c.pushAuthKey(V.alertKey)).toBe(V.pushAuthKey);
  });
  it('derives the device slot with the circle document-id HMAC', async () => {
    expect(await createHearthCrypto().docId(V.alertKey, V.slotLabel)).toBe(V.slot);
  });
  it('signs registrations and pings exactly as the server checks them', async () => {
    const r = V.registration;
    expect(await c.tokenHash(r.token)).toBe(r.tokenHash);
    expect(await c.registrationMac(V.pushAuthKey, V.slot, r.token, r.ts)).toBe(r.mac);
    for (const p of V.pings)
      expect(await c.pingMac(V.pushAuthKey, p.pingId, V.slot, p.ts)).toBe(p.mac);
  });
});
