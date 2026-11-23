// Hearth push over Firestore (formats: packages/conformance/hearth/push.json):
//   circles/{id}/hearthPushAuth/key  = { key, at }  the circle's push-auth key, create-only;
//   circles/{id}/hearthPush/{slot}   = { token, ts, mac, updatedAt, expireAt };
//   circles/{id}/hearthPing/{pingId} = { slot, ts, mac, at, expireAt }.
// pushAuthKey = HKDF-SHA256(alertKey, salt = "", info = "inclusion-hearth-push-v1"): only members
// can derive it, the alert key can't be recovered from it and it decrypts nothing. MACs are
// HMAC-SHA256 under it, first 16 bytes. No uid, no name, no content; no client can read any of it.
// Every write goes through the egress module, so it is on the privacy ledger before it leaves.
import type { FirebaseApp } from 'firebase/app';
import { deleteDoc, doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import type { HearthPushStorePort, NewLedgerEntry, PushCircle } from '../../application';
import { b64url } from '../brief/sealing';
import { firestore } from '../bundle/firestoreTrials';
import type { Egress } from '../egress';

const HOST = 'firestore.googleapis.com';
export const PUSH_AUTH_INFO = 'inclusion-hearth-push-v1';
/** Matches the rules' caps (30 days, one hour), less a minute of clock skew. */
const PUSH_TTL_MS = 720 * 3_600_000 - 60_000;
const PING_TTL_MS = 3_600_000 - 60_000;

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
const raw = (s: string): Bytes => b64url.decode(s) as Bytes;

const entry = (purpose: NewLedgerEntry['purpose'], bytesOut: number): NewLedgerEntry => ({
  host: HOST,
  purpose,
  bytesOut,
  bytesIn: 0,
  dataClass: 'NONE',
  carriesPatientData: false,
});

export interface PushAuthCrypto {
  pushAuthKey(alertKey: string): Promise<string>;
  tokenHash(token: string): Promise<string>;
  registrationMac(key: string, slot: string, token: string, ts: number): Promise<string>;
  pingMac(key: string, pingId: string, slot: string, ts: number): Promise<string>;
}

export function pushAuthCrypto(subtle: SubtleCrypto = globalThis.crypto.subtle): PushAuthCrypto {
  const hmac16 = async (key: string, text: string) => {
    const k = await subtle.importKey('raw', raw(key), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    return b64url.encode(new Uint8Array(await subtle.sign('HMAC', k, utf8(text))).slice(0, 16));
  };
  const tokenHash = async (token: string) =>
    b64url.encode(new Uint8Array(await subtle.digest('SHA-256', utf8(token))));
  return {
    async pushAuthKey(alertKey) {
      const base = await subtle.importKey('raw', raw(alertKey), 'HKDF', false, ['deriveBits']);
      const bits = await subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(PUSH_AUTH_INFO) },
        base,
        256,
      );
      return b64url.encode(new Uint8Array(bits));
    },
    tokenHash,
    registrationMac: async (key, slot, token, ts) =>
      hmac16(key, `reg\n${slot}\n${await tokenHash(token)}\n${ts}`),
    pingMac: (key, pingId, slot, ts) => hmac16(key, `ping\n${pingId}\n${slot}\n${ts}`),
  };
}

export function createFirestorePush(
  app: FirebaseApp,
  egress: Egress,
  deps: { readonly now?: () => number; readonly crypto?: PushAuthCrypto } = {},
): HearthPushStorePort {
  const now = deps.now ?? Date.now;
  const c = deps.crypto ?? pushAuthCrypto();
  const ref = (circle: string, box: 'hearthPush' | 'hearthPing' | 'hearthPushAuth', id: string) =>
    doc(firestore(app), 'circles', circle, box, id);
  /** Circles whose push-auth key this session already registered (or found registered). */
  const authed = new Set<string>();
  return {
    async ensureAuth(pc: PushCircle) {
      if (authed.has(pc.circle)) return;
      const key = await c.pushAuthKey(pc.alertKey);
      // Create-only: when another member registered it first, the write is refused, which is fine.
      await egress
        .send(entry('HEARTH_PUSH_REGISTRATION', key.length), () =>
          setDoc(ref(pc.circle, 'hearthPushAuth', 'key'), { key, at: serverTimestamp() }),
        )
        .catch(() => undefined);
      authed.add(pc.circle);
    },
    async register(pc, token) {
      const key = await c.pushAuthKey(pc.alertKey);
      const ts = now();
      const mac = await c.registrationMac(key, pc.slot, token, ts);
      await egress.send(entry('HEARTH_PUSH_REGISTRATION', token.length + mac.length + 8), () =>
        setDoc(ref(pc.circle, 'hearthPush', pc.slot), {
          token,
          ts,
          mac,
          updatedAt: serverTimestamp(),
          expireAt: Timestamp.fromMillis(ts + PUSH_TTL_MS),
        }),
      );
    },
    async unregister(pc) {
      await egress
        .send(entry('HEARTH_PUSH_REGISTRATION', 0), () =>
          deleteDoc(ref(pc.circle, 'hearthPush', pc.slot)),
        )
        .catch(() => undefined);
    },
    async ping(pc, id) {
      const key = await c.pushAuthKey(pc.alertKey);
      const ts = now();
      const mac = await c.pingMac(key, id, pc.slot, ts);
      await egress.send(entry('HEARTH_PUSH_PING', pc.slot.length + mac.length + 8), () =>
        setDoc(ref(pc.circle, 'hearthPing', id), {
          slot: pc.slot,
          ts,
          mac,
          at: serverTimestamp(),
          expireAt: Timestamp.fromMillis(ts + PING_TTL_MS),
        }),
      );
    },
  };
}
