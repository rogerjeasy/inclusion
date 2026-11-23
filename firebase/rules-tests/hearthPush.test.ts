// Firestore rules: Hearth content-free push. A device's Cloud Messaging token lives under a random
// slot with no uid; a ping carries only the sender's slot. Neither is readable by any client.
// Run with `pnpm test:rules`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';

let env: RulesTestEnvironment;
const CIRCLE = 'AbCdEfGhIjKlMnOpQrStUv';
const SLOT = 'ZyXwVuTsRqPoNmLkJiHgFe';
const PING = 'Pp0123456789abcdefghij';
const TOKEN = 'fcm-Token_123:APA91bHabcdefghijklmnopqrstuvwxyz';

const hours = (h: number) => Timestamp.fromMillis(Date.now() + h * 3_600_000 - 60_000);
const AUTH = 'CPbdSRLTonM68vnyW5_cq-tqcW-MBFjBf1JGsrHYtXA';
const MAC = 'TIieVJhEWhtY2hmecv070A';
const reg = (extra: Record<string, unknown> = {}, ttlHours = 720) => ({
  token: TOKEN,
  ts: Date.now(),
  mac: MAC,
  updatedAt: serverTimestamp(),
  expireAt: hours(ttlHours),
  ...extra,
});
const ping = (extra: Record<string, unknown> = {}, ttlHours = 1) => ({
  slot: SLOT,
  ts: Date.now(),
  mac: MAC,
  at: serverTimestamp(),
  expireAt: hours(ttlHours),
  ...extra,
});

const demo = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-inclusion',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
});
afterAll(async () => {
  await env.cleanup();
});

describe('push registrations', () => {
  const put = (data: Record<string, unknown>, slot = SLOT, circle = CIRCLE) =>
    setDoc(doc(demo('tab-1'), 'circles', circle, 'hearthPush', slot), data);

  it('lets a signed-in device register, refresh and delete its slot', async () => {
    await assertSucceeds(put(reg()));
    await assertSucceeds(put(reg({ token: `${TOKEN}x` })));
    await assertSucceeds(deleteDoc(doc(demo('tab-1'), 'circles', CIRCLE, 'hearthPush', SLOT)));
  });
  it('never lets a client read tokens', async () => {
    await assertSucceeds(put(reg()));
    await assertFails(getDoc(doc(demo('tab-2'), 'circles', CIRCLE, 'hearthPush', SLOT)));
    await assertFails(getDocs(collection(demo('tab-2'), 'circles', CIRCLE, 'hearthPush')));
    await assertFails(getDocs(collectionGroup(demo('tab-2'), 'hearthPush')));
  });
  it('requires sign-in', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(anon, 'circles', CIRCLE, 'hearthPush', SLOT), reg()));
  });
  it('rejects any other field: no uid, no name, no platform detail', async () => {
    await assertFails(put(reg({ uid: 'tab-1' })));
    await assertFails(put(reg({ name: 'Rosa' })));
  });
  it('requires a timestamp and a well-formed MAC', async () => {
    const unsigned: Record<string, unknown> = reg();
    delete unsigned.mac;
    await assertFails(put(unsigned));
    await assertFails(put(reg({ mac: 'short' })));
    await assertFails(put(reg({ ts: '1' })));
    await assertFails(put(reg({ key: AUTH })));
  });
  it('validates the token shape and size', async () => {
    await assertFails(put(reg({ token: 'short' })));
    await assertFails(put(reg({ token: 'has spaces in it, which tokens never do' })));
    await assertFails(put(reg({ token: 'a'.repeat(4097) })));
    await assertFails(put(reg({ token: 42 })));
  });
  it('uses the server clock and caps the expiry at 30 days', async () => {
    await assertFails(put({ ...reg(), updatedAt: Timestamp.now() }));
    await assertFails(put(reg({}, 721)));
    await assertFails(put({ ...reg(), expireAt: Timestamp.fromMillis(Date.now() - 1000) }));
  });
  it('rejects a bad slot or circle id', async () => {
    await assertFails(put(reg(), 'short'));
    await assertFails(put(reg(), SLOT, 'short'));
  });
});

describe('pings', () => {
  const send = (data: Record<string, unknown>, id = PING) =>
    setDoc(doc(demo('tab-1'), 'circles', CIRCLE, 'hearthPing', id), data);

  it('accepts a content-free ping and nothing more', async () => {
    await assertSucceeds(send(ping()));
    await assertFails(send(ping({ kind: 'RED_FLAG' }), 'Qq0123456789abcdefghij'));
    await assertFails(send(ping({ text: 'Rosa may need a call' }), 'Rr0123456789abcdefghij'));
  });
  it('is write-once and unreadable', async () => {
    await assertSucceeds(send(ping()));
    await assertFails(send(ping()));
    await assertFails(getDoc(doc(demo('tab-2'), 'circles', CIRCLE, 'hearthPing', PING)));
    await assertFails(deleteDoc(doc(demo('tab-1'), 'circles', CIRCLE, 'hearthPing', PING)));
  });
  it('validates the slot, the server clock and a one-hour expiry', async () => {
    await assertFails(send(ping({ slot: 'uid:alice' })));
    await assertFails(send(ping({ ts: '1' })));
    await assertFails(send(ping({ mac: 'x' })));
    const unsigned: Record<string, unknown> = ping();
    delete unsigned.mac;
    await assertFails(send(unsigned));
    await assertFails(send({ ...ping(), at: Timestamp.now() }));
    await assertFails(send(ping({}, 2)));
    await assertFails(send(ping(), 'x'));
  });
  it('keeps the rate-limit documents server-only', async () => {
    await assertFails(getDoc(doc(demo('tab-1'), 'hearthPushRate', CIRCLE)));
    await assertFails(setDoc(doc(demo('tab-1'), 'hearthPushRate', CIRCLE), { n: 0 }));
  });
});

describe('the circle push-auth key', () => {
  const auth = (data: Record<string, unknown>, id = 'key') =>
    setDoc(doc(demo('tab-1'), 'circles', CIRCLE, 'hearthPushAuth', id), data);

  it('is registered once, and never read, changed or deleted', async () => {
    await assertSucceeds(auth({ key: AUTH, at: serverTimestamp() }));
    await assertFails(auth({ key: AUTH, at: serverTimestamp() }));
    await assertFails(getDoc(doc(demo('tab-2'), 'circles', CIRCLE, 'hearthPushAuth', 'key')));
    await assertFails(deleteDoc(doc(demo('tab-1'), 'circles', CIRCLE, 'hearthPushAuth', 'key')));
  });
  it('checks the shape, the server clock and the document id', async () => {
    await assertFails(auth({ key: 'short', at: serverTimestamp() }));
    await assertFails(auth({ key: AUTH, at: Timestamp.now() }));
    await assertFails(auth({ key: AUTH, at: serverTimestamp(), extra: 1 }));
    await assertFails(auth({ key: AUTH, at: serverTimestamp() }, 'other'));
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(anon, 'circles', CIRCLE, 'hearthPushAuth', 'key'), {
        key: AUTH,
        at: serverTimestamp(),
      }),
    );
  });
});
