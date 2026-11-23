// Hearth push, the pure pieces: the status the Family circle page shows, the device slot, and that
// a ping or a removal goes only to real (CLOUD) circles.
import { loadHearth } from '@inclusion/conformance';
import { createHearthCrypto } from '../../infra/hearth/crypto';
import { fakePush } from '../../test/fakePush';
import { forgetPush, pingCircle, pushCircle, pushStatus } from './push';
import { DEFAULT_HEARTH_SETTINGS, type HearthMembership } from './state';

const V = loadHearth('push') as { alertKey: string; deviceId: string; slot: string };
const crypto = createHearthCrypto();
const member = (over: Partial<HearthMembership> = {}): HearthMembership =>
  ({
    v: 1,
    deviceId: V.deviceId,
    keys: { circle: 'AbCdEfGhIjKlMnOpQrStUv', alertKey: V.alertKey },
    transport: 'CLOUD',
    settings: DEFAULT_HEARTH_SETTINGS,
    ...over,
  }) as HearthMembership;

describe('pushStatus', () => {
  it('follows the services, the circle, the permission and the setting', () => {
    const f = fakePush();
    expect(pushStatus(undefined, member())).toBe('UNAVAILABLE');
    expect(pushStatus(f.port, null)).toBe('UNAVAILABLE');
    expect(pushStatus(f.port, member({ transport: 'DEMO' }))).toBe('DEMO');
    expect(pushStatus(f.port, member())).toBe('OFF');
    f.permission = 'granted';
    expect(pushStatus(f.port, member())).toBe('OFF');
    expect(
      pushStatus(f.port, member({ settings: { ...DEFAULT_HEARTH_SETTINGS, push: true } })),
    ).toBe('ON');
    f.permission = 'denied';
    expect(
      pushStatus(f.port, member({ settings: { ...DEFAULT_HEARTH_SETTINGS, push: true } })),
    ).toBe('BLOCKED');
    f.permission = 'unsupported';
    expect(pushStatus(f.port, member())).toBe('UNAVAILABLE');
  });
});

describe('pushCircle, pingCircle and forgetPush', () => {
  it('derive the shared slot and act only on CLOUD circles', async () => {
    expect((await pushCircle(crypto, member())).slot).toBe(V.slot);
    const f = fakePush();
    await pingCircle(crypto, f.port, member({ transport: 'DEMO' }));
    await forgetPush(crypto, f.port, member({ transport: 'DEMO' }));
    await pingCircle(crypto, undefined, member());
    expect(f.pings).toEqual([]);
    await pingCircle(crypto, f.port, member());
    expect(f.pings[0]?.c.slot).toBe(V.slot);
    expect(f.pings[0]?.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await forgetPush(crypto, f.port, member());
    expect(f.unregistered.map((c) => c.slot)).toEqual([V.slot]);
  });
});
