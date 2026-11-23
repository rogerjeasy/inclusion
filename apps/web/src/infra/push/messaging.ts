// Cloud Messaging on the web, for Hearth push only. The token comes from firebase/messaging with
// the project's public VAPID key (VITE_FIREBASE_VAPID_KEY, never hard-coded) and our own small
// service worker (/hearth-push-sw.js, its own scope), which shows the generic notice and never
// reads a payload. No VAPID key, no service worker or no Push API: push is unavailable, and alerts
// still show when the app is open.
import type { FirebaseApp } from 'firebase/app';
import type { PushMessagingPort, PushPermission } from '../../application';
import type { Egress } from '../egress';

/** The registration endpoint the SDK calls (subscribe and refresh). */
export const FCM_REGISTRATION_HOST = 'fcmregistrations.googleapis.com';
export const PUSH_WORKER_URL = '/hearth-push-sw.js';
export const PUSH_WORKER_SCOPE = '/hearth-push/';

/** The public VAPID key, by static property access only (AGENTS.md §1.5). */
export function readVapidKey(): string | undefined {
  const k = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  return typeof k === 'string' && /^[A-Za-z0-9_-]{80,100}$/.test(k) ? k : undefined;
}

export interface BrowserPush {
  readonly notification:
    | {
        readonly permission: NotificationPermission;
        requestPermission(): Promise<NotificationPermission>;
      }
    | undefined;
  readonly serviceWorker: ServiceWorkerContainer | undefined;
  readonly hasPushManager: boolean;
}

const browser = (): BrowserPush => ({
  notification: typeof Notification === 'undefined' ? undefined : Notification,
  serviceWorker:
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? navigator.serviceWorker
      : undefined,
  hasPushManager: typeof window !== 'undefined' && 'PushManager' in window,
});

export type GetToken = (
  app: FirebaseApp,
  vapidKey: string,
  registration: ServiceWorkerRegistration,
) => Promise<string | null>;

/** The SDK, loaded only when someone turns push on (it stays out of the main bundle). */
const sdkToken: GetToken = async (app, vapidKey, registration) => {
  const m = await import('firebase/messaging');
  if (!(await m.isSupported())) return null;
  return m.getToken(m.getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
};

export function createWebPushMessaging(
  app: FirebaseApp,
  egress: Egress,
  vapidKey: string | undefined,
  deps: { readonly browser?: () => BrowserPush; readonly getToken?: GetToken } = {},
): PushMessagingPort {
  const env = deps.browser ?? browser;
  const getToken = deps.getToken ?? sdkToken;
  const permission = (): PushPermission => {
    const b = env();
    if (!vapidKey || !b.notification || !b.serviceWorker || !b.hasPushManager) return 'unsupported';
    return b.notification.permission;
  };
  return {
    permission,
    async token(ask) {
      const b = env();
      if (permission() === 'unsupported' || !vapidKey || !b.notification || !b.serviceWorker)
        return null;
      let p = b.notification.permission;
      if (p === 'default' && ask) p = await b.notification.requestPermission();
      if (p !== 'granted') return null;
      try {
        const reg = await b.serviceWorker.register(PUSH_WORKER_URL, { scope: PUSH_WORKER_SCOPE });
        return await egress.send(
          {
            host: FCM_REGISTRATION_HOST,
            purpose: 'HEARTH_PUSH_REGISTRATION',
            bytesOut: 0,
            bytesIn: 0,
            dataClass: 'NONE',
            carriesPatientData: false,
          },
          () => getToken(app, vapidKey, reg),
        );
      } catch {
        return null;
      }
    },
  };
}
