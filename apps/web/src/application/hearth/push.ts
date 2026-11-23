// Hearth content-free push: the ports and the pure pieces. A device that turns push on puts its
// Cloud Messaging token in its circle under a slot only circle members can derive (an HMAC of its
// device id under the circle's alert key), so the server holds a token with no uid and no name.
// Every member also derives the circle's push-auth key (HKDF of the alert key; it decrypts nothing)
// and the first to need it registers it once. Registrations and pings carry an HMAC under it, so the
// hearthPing function can tell a member from anyone else who knows the circle id. Raising an alert
// writes a ping (the sender's slot, a timestamp and that MAC, nothing else); every other device
// then gets the same generic notice, and the app reads the change from the mailbox once the person
// opens it. The infra adapter does the HKDF and HMACs (packages/conformance/hearth/push.json).
import type { HearthCryptoPort } from './ports';
import type { HearthMembership } from './state';

/** The browser's (or OS's) notification permission; `unsupported` when push can't work here. */
export type PushPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface PushMessagingPort {
  permission(): PushPermission;
  /**
   * This device's Cloud Messaging token, or null. With `ask`, it first asks for permission (call
   * it from a tap). The registration request is recorded on the privacy ledger.
   */
  token(ask: boolean): Promise<string | null>;
}

/** One device's place in one circle, for the push adapter (which derives the push-auth key). */
export interface PushCircle {
  readonly circle: string;
  /** The circle's alert key: the push-auth key is derived from it on this device. */
  readonly alertKey: string;
  /** This device's slot. */
  readonly slot: string;
}

export interface HearthPushStorePort {
  /** circles/{circle}/hearthPushAuth/key = { key, at }, once per circle (create-only). */
  ensureAuth(c: PushCircle): Promise<void>;
  /** circles/{circle}/hearthPush/{slot} = { token, ts, mac, updatedAt, expireAt }. */
  register(c: PushCircle, token: string): Promise<void>;
  unregister(c: PushCircle): Promise<void>;
  /** circles/{circle}/hearthPing/{id} = { slot, ts, mac, at, expireAt }. */
  ping(c: PushCircle, id: string): Promise<void>;
}

export interface HearthPushServices {
  readonly messaging: PushMessagingPort;
  readonly store: HearthPushStorePort;
}

/**
 * How push looks on this device for the open circle. DEMO: the simulated laptop lives in this
 * browser and needs none. BLOCKED: the person (or the browser) refused notifications.
 */
export type PushStatus = 'UNAVAILABLE' | 'DEMO' | 'BLOCKED' | 'OFF' | 'ON';

export function pushStatus(
  services: HearthPushServices | null | undefined,
  m: HearthMembership | null,
): PushStatus {
  if (!services || !m) return 'UNAVAILABLE';
  if (m.transport === 'DEMO') return 'DEMO';
  const p = services.messaging.permission();
  if (p === 'unsupported') return 'UNAVAILABLE';
  if (p === 'denied') return 'BLOCKED';
  return m.settings.push === true && p === 'granted' ? 'ON' : 'OFF';
}

/** This device's place in its circle: the slot is stable per device and key epoch, opaque to the server. */
export async function pushCircle(
  crypto: HearthCryptoPort,
  m: HearthMembership,
): Promise<PushCircle> {
  return {
    circle: m.keys.circle,
    alertKey: m.keys.alertKey,
    slot: await crypto.docId(m.keys.alertKey, `hearth-push:${m.deviceId}`),
  };
}

/**
 * After an alert is published: wake the circle's other devices. Sent whether or not anyone turned
 * push on (this device can't know), and it never fails the alert itself.
 */
export async function pingCircle(
  crypto: HearthCryptoPort,
  push: HearthPushServices | undefined,
  m: HearthMembership,
): Promise<void> {
  if (!push || m.transport !== 'CLOUD') return;
  await push.store.ping(await pushCircle(crypto, m), crypto.randomId());
}

/** On leaving a circle: take this device's token out of it. */
export async function forgetPush(
  crypto: HearthCryptoPort,
  push: HearthPushServices | undefined,
  m: HearthMembership,
): Promise<void> {
  if (!push || m.transport !== 'CLOUD') return;
  await push.store.unregister(await pushCircle(crypto, m));
}
