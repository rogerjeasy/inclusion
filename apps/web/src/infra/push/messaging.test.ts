// Web push registration with a fake browser and a fake SDK: unavailable without a VAPID key or the
// Push API, asks only from a tap, and records the registration request on the privacy ledger.
import type { FirebaseApp } from 'firebase/app';
import type { NewLedgerEntry } from '../../application';
import type { Egress } from '../egress';
import { createWebPushMessaging, type BrowserPush } from './messaging';

const VAPID = 'B'.repeat(87);
const app = {} as FirebaseApp;

function setup(permission: NotificationPermission, answer: NotificationPermission = 'granted') {
  const entries: NewLedgerEntry[] = [];
  const egress = {
    send: async <T>(e: NewLedgerEntry, request: () => Promise<T>) => {
      entries.push(e);
      return request();
    },
  } as unknown as Egress;
  const notification = {
    permission,
    requestPermission: async () => {
      notification.permission = answer;
      return answer;
    },
  };
  const registered: string[] = [];
  const browser = (): BrowserPush => ({
    notification,
    serviceWorker: {
      register: async (url: string) => {
        registered.push(url);
        return {} as ServiceWorkerRegistration;
      },
    } as unknown as ServiceWorkerContainer,
    hasPushManager: true,
  });
  const getToken = async () => 'fcm-token_123:abc';
  return { egress, entries, browser, getToken, registered, notification };
}

describe('web push messaging', () => {
  it('is unavailable without a VAPID key or the Push API', async () => {
    const s = setup('granted');
    const m = createWebPushMessaging(app, s.egress, undefined, s);
    expect(m.permission()).toBe('unsupported');
    expect(await m.token(true)).toBeNull();
    const noPush = createWebPushMessaging(app, s.egress, VAPID, {
      ...s,
      browser: () => ({ ...s.browser(), hasPushManager: false }),
    });
    expect(noPush.permission()).toBe('unsupported');
  });
  it('asks only when told to, then registers its own worker and records the request', async () => {
    const s = setup('default');
    const m = createWebPushMessaging(app, s.egress, VAPID, s);
    expect(await m.token(false)).toBeNull();
    expect(s.entries).toEqual([]);
    expect(await m.token(true)).toBe('fcm-token_123:abc');
    expect(s.registered).toEqual(['/hearth-push-sw.js']);
    expect(s.entries).toEqual([
      expect.objectContaining({
        purpose: 'HEARTH_PUSH_REGISTRATION',
        dataClass: 'NONE',
        carriesPatientData: false,
      }),
    ]);
  });
  it('returns nothing when the person says no', async () => {
    const s = setup('default', 'denied');
    const m = createWebPushMessaging(app, s.egress, VAPID, s);
    expect(await m.token(true)).toBeNull();
    expect(m.permission()).toBe('denied');
  });
});
