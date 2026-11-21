// Firestore rules: Hearth circle mailboxes (PRV-14). Ciphertext only, minimal envelope, bounded
// expiry, and nothing that reaches anyone's users/{uid}. Run with `pnpm test:rules`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Bytes,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';

let env: RulesTestEnvironment;
const CIRCLE = 'AbCdEfGhIjKlMnOpQrStUv'; // 22 base64url characters = 128 bits
const DOC = 'ZyXwVuTsRqPoNmLkJiHgFe';

const hours = (h: number) => Timestamp.fromMillis(Date.now() + h * 3_600_000 - 60_000);
const sealed = (extra: Record<string, unknown> = {}, ttlHours = 24) => ({
  ct: Bytes.fromUint8Array(new Uint8Array([1, 2, 3])),
  iv: Bytes.fromUint8Array(new Uint8Array(12)),
  v: 1,
  updatedAt: serverTimestamp(),
  expireAt: hours(ttlHours),
  ...extra,
});

const demo = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const account = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: 'password' } }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-inclusion',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice/vault/facts'), {
      ct: Bytes.fromUint8Array(new Uint8Array([9])),
      iv: Bytes.fromUint8Array(new Uint8Array(12)),
      v: 1,
      updatedAt: Timestamp.now(),
    });
  });
});
afterAll(async () => {
  await env.cleanup();
});

describe('circle mailboxes: two separate anonymous users share by capability', () => {
  it('lets one device write ciphertext and another read, list and delete it', async () => {
    await assertSucceeds(
      setDoc(doc(demo('tab-1'), 'circles', CIRCLE, 'hearthDocs', DOC), sealed({}, 720)),
    );
    const other = demo('tab-2');
    await assertSucceeds(getDoc(doc(other, 'circles', CIRCLE, 'hearthDocs', DOC)));
    await assertSucceeds(getDocs(collection(other, 'circles', CIRCLE, 'hearthDocs')));
    await assertSucceeds(deleteDoc(doc(other, 'circles', CIRCLE, 'hearthDocs', DOC)));
  });

  it('accepts an opaque recipient id and lists by it (the relay inbox)', async () => {
    const db = account('ana');
    await assertSucceeds(
      setDoc(doc(db, 'circles', CIRCLE, 'hearthInbox', DOC), sealed({ rk: 'Ab_-0123456' })),
    );
    await assertSucceeds(
      getDocs(
        query(collection(db, 'circles', CIRCLE, 'hearthInbox'), where('rk', '==', 'Ab_-0123456')),
      ),
    );
  });

  it('accepts the pairing slots, with a one-hour expiry at most', async () => {
    const db = demo('tab-1');
    await assertSucceeds(setDoc(doc(db, 'circles', CIRCLE, 'hearthPair', 'offer'), sealed({}, 1)));
    await assertFails(setDoc(doc(db, 'circles', CIRCLE, 'hearthPair', 'answer'), sealed({}, 2)));
  });

  it('requires sign-in (an App Check-backed session) for everything', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(anon, 'circles', CIRCLE, 'hearthDocs', DOC), sealed()));
    await assertFails(getDoc(doc(anon, 'circles', CIRCLE, 'hearthDocs', DOC)));
  });
});

describe('circle envelope validation', () => {
  const put = (data: Record<string, unknown>, box = 'hearthInbox', id = DOC, circle = CIRCLE) =>
    setDoc(doc(demo('tab-1'), 'circles', circle, box, id), data);

  it('rejects any readable field', async () => {
    await assertFails(put(sealed({ name: 'Rosa' })));
    await assertFails(put(sealed({ facts: { ecog: 1 } })));
  });
  it('rejects plaintext in place of ciphertext, and a wrong IV', async () => {
    await assertFails(put({ ...sealed(), ct: 'hello' }));
    await assertFails(put({ ...sealed(), iv: Bytes.fromUint8Array(new Uint8Array(8)) }));
    await assertFails(put({ ...sealed(), ct: Bytes.fromUint8Array(new Uint8Array(0)) }));
  });
  it('rejects oversized ciphertext', async () => {
    await assertFails(put({ ...sealed(), ct: Bytes.fromUint8Array(new Uint8Array(65537)) }));
  });
  it('uses the server clock and bounds the expiry per box', async () => {
    await assertFails(put({ ...sealed(), updatedAt: Timestamp.now() }));
    await assertFails(put(sealed({}, 25))); // inbox: one day at most
    await assertFails(put({ ...sealed(), expireAt: Timestamp.fromMillis(Date.now() - 1000) }));
    await assertSucceeds(put(sealed({}, 720), 'hearthKeys'));
    await assertFails(put(sealed({}, 721), 'hearthDocs'));
  });
  it('rejects a bad version, recipient id, box or id', async () => {
    await assertFails(put({ ...sealed(), v: 0 }));
    await assertFails(put({ ...sealed(), v: '1' }));
    await assertFails(put(sealed({ rk: 'uid:alice' })));
    await assertFails(put(sealed(), 'notes'));
    await assertFails(put(sealed(), 'hearthDocs', 'x'));
    await assertFails(put(sealed(), 'hearthDocs', DOC, 'short'));
  });
  it('holds nothing at the circle root', async () => {
    await assertFails(setDoc(doc(demo('tab-1'), 'circles', CIRCLE), sealed()));
    await assertFails(getDoc(doc(demo('tab-1'), 'circles', CIRCLE)));
  });
});

describe('no cross-user access through circles', () => {
  it('a circle member still cannot read another user’s data', async () => {
    await assertSucceeds(
      setDoc(doc(demo('bob'), 'circles', CIRCLE, 'hearthDocs', DOC), sealed({}, 720)),
    );
    await assertFails(getDoc(doc(demo('bob'), 'users/alice/vault/facts')));
    await assertFails(getDocs(collectionGroup(demo('bob'), 'vault')));
  });
  it('collection-group queries across circles are closed', async () => {
    await assertFails(getDocs(collectionGroup(demo('bob'), 'hearthDocs')));
    await assertFails(getDocs(collection(demo('bob'), 'circles')));
  });
});
