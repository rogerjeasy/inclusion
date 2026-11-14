// Firestore rules: per-user isolation (users/{uid}). Run with `pnpm test:rules` (Firestore emulator).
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
  Bytes,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

const sealed = () => ({
  ct: Bytes.fromUint8Array(new Uint8Array([1, 2, 3])),
  iv: Bytes.fromUint8Array(new Uint8Array(12)),
  v: 1,
  updatedAt: serverTimestamp(),
});

const account = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: 'password' } }).firestore();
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
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const seed = { ...sealed(), updatedAt: Timestamp.now() };
    await setDoc(doc(db, 'users/alice'), seed);
    await setDoc(doc(db, 'users/alice/vault/facts'), seed);
    await setDoc(doc(db, 'users/demo-1/vault/facts'), seed);
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('owner access', () => {
  it('lets a user read, write and delete their own data', async () => {
    const db = account('alice');
    await assertSucceeds(getDoc(doc(db, 'users/alice')));
    await assertSucceeds(getDoc(doc(db, 'users/alice/vault/facts')));
    await assertSucceeds(getDocs(collection(db, 'users/alice/vault')));
    await assertSucceeds(setDoc(doc(db, 'users/alice/vault/results'), sealed()));
    await assertSucceeds(deleteDoc(doc(db, 'users/alice/vault/results')));
  });

  it('lets a demo instance use its own space', async () => {
    const db = demo('demo-1');
    await assertSucceeds(getDoc(doc(db, 'users/demo-1/vault/facts')));
    await assertSucceeds(setDoc(doc(db, 'users/demo-1/vault/results'), sealed()));
  });
});

describe('isolation between users', () => {
  it('denies signed-out visitors', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDoc(doc(db, 'users/alice/vault/facts')));
    await assertFails(setDoc(doc(db, 'users/alice/vault/x'), sealed()));
  });

  it('denies another account', async () => {
    const db = account('bob');
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDoc(doc(db, 'users/alice/vault/facts')));
    await assertFails(getDocs(collection(db, 'users/alice/vault')));
    await assertFails(setDoc(doc(db, 'users/alice/vault/facts'), sealed()));
    await assertFails(deleteDoc(doc(db, 'users/alice/vault/facts')));
  });

  it('keeps demo instances apart from each other and from accounts', async () => {
    const other = demo('demo-2');
    await assertFails(getDoc(doc(other, 'users/demo-1/vault/facts')));
    await assertFails(setDoc(doc(other, 'users/demo-1/vault/facts'), sealed()));
    await assertFails(getDoc(doc(other, 'users/alice/vault/facts')));
    await assertFails(getDoc(doc(account('alice'), 'users/demo-1/vault/facts')));
  });

  it('never lets anyone list users or query across them', async () => {
    await assertFails(getDocs(collection(account('alice'), 'users')));
    await assertFails(getDocs(collectionGroup(account('alice'), 'vault')));
  });

  it('gives staff claims no access to user data', async () => {
    const admin = env.authenticatedContext('root', { admin: true, reviewer: true }).firestore();
    await assertFails(getDoc(doc(admin, 'users/alice/vault/facts')));
  });
});

describe('ciphertext only', () => {
  it('rejects readable health data', async () => {
    const db = account('alice');
    await assertFails(setDoc(doc(db, 'users/alice/vault/facts'), { her2_status: 'LOW' }));
    await assertFails(setDoc(doc(db, 'users/alice/vault/facts'), { ...sealed(), her2: 'LOW' }));
  });

  it('rejects a client-chosen timestamp and a malformed IV', async () => {
    const db = account('alice');
    await assertFails(
      setDoc(doc(db, 'users/alice/vault/facts'), { ...sealed(), updatedAt: Timestamp.now() }),
    );
    await assertFails(
      setDoc(doc(db, 'users/alice/vault/facts'), {
        ...sealed(),
        iv: Bytes.fromUint8Array(new Uint8Array(4)),
      }),
    );
  });
});
