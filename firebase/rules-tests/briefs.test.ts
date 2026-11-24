// Firestore rules: the Round-Trip Brief relay (CARE-02/03). Run with `pnpm test:rules`.
// Reading needs only the 128-bit id (the capability); every write needs a signed-in user too.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

const ID = 'aaaaaaaaaaaaaaaaaaaaaa';
const patient = () => env.authenticatedContext('alice').firestore();
// The demo, and the clinician viewer's throwaway user, sign in anonymously.
const anonymous = (uid = 'anon-1') =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const visitor = () => env.unauthenticatedContext().firestore();

const bytes = (n: number) => Bytes.fromUint8Array(new Uint8Array(n).fill(7));
const inDays = (d: number) => Timestamp.fromMillis(Date.now() + d * 86_400_000);
const brief = (over: Record<string, unknown> = {}) => ({
  ct: bytes(64),
  iv: bytes(12),
  v: 1,
  createdAt: serverTimestamp(),
  expireAt: inDays(6),
  ...over,
});
const answer = (over: Record<string, unknown> = {}) => ({
  ct: bytes(64),
  iv: bytes(12),
  createdAt: serverTimestamp(),
  ...over,
});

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
    await setDoc(doc(db, `briefs/${ID}`), {
      ct: bytes(64),
      iv: bytes(12),
      v: 1,
      createdAt: Timestamp.now(),
      expireAt: inDays(6),
    });
    await setDoc(doc(db, 'briefs/old'), {
      ct: bytes(64),
      iv: bytes(12),
      v: 1,
      createdAt: Timestamp.fromMillis(Date.now() - 8 * 86_400_000),
      expireAt: inDays(-1),
    });
    await setDoc(doc(db, `briefs/${ID}/answers/a1`), {
      ct: bytes(64),
      iv: bytes(12),
      createdAt: Timestamp.now(),
    });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('briefs', () => {
  it('lets a signed-in patient (an account or a demo) share a well-formed brief', async () => {
    await assertSucceeds(setDoc(doc(patient(), 'briefs/b1'), brief()));
    await assertSucceeds(setDoc(doc(anonymous(), 'briefs/b2'), brief()));
  });

  it('rejects a brief from someone who is not signed in', async () => {
    await assertFails(setDoc(doc(visitor(), 'briefs/b3'), brief()));
  });

  it('keeps the size and shape checks', async () => {
    const db = patient();
    const bad = [
      brief({ ct: bytes(65537) }),
      brief({ ct: 'plain text' }),
      brief({ expireAt: inDays(8) }),
      brief({ createdAt: Timestamp.fromMillis(0) }),
      brief({ facts: { her2_status: 'LOW' } }),
    ];
    for (const [i, b] of bad.entries()) await assertFails(setDoc(doc(db, `briefs/bad${i}`), b));
  });

  it('lets anyone with the id read a brief, but no one list, change or delete one', async () => {
    await assertSucceeds(getDoc(doc(visitor(), `briefs/${ID}`)));
    await assertFails(getDocs(collection(patient(), 'briefs')));
    for (const db of [patient(), anonymous(), visitor()]) {
      await assertFails(updateDoc(doc(db, `briefs/${ID}`), { v: 2 }));
      await assertFails(deleteDoc(doc(db, `briefs/${ID}`)));
    }
  });
});

describe('brief answers', () => {
  it("lets the clinician viewer's anonymous user answer an open brief", async () => {
    await assertSucceeds(
      addDoc(collection(anonymous('viewer-1'), `briefs/${ID}/answers`), answer()),
    );
  });

  it('rejects an answer from someone who is not signed in', async () => {
    await assertFails(addDoc(collection(visitor(), `briefs/${ID}/answers`), answer()));
  });

  it('rejects an answer to an expired brief, or a malformed one', async () => {
    const db = anonymous();
    await assertFails(addDoc(collection(db, 'briefs/old/answers'), answer()));
    await assertFails(addDoc(collection(db, `briefs/${ID}/answers`), answer({ ct: bytes(65537) })));
    await assertFails(addDoc(collection(db, `briefs/${ID}/answers`), answer({ note: 'hi' })));
    await assertFails(
      addDoc(collection(db, `briefs/${ID}/answers`), answer({ createdAt: Timestamp.now() })),
    );
  });

  it('lets the patient read the answers, and no one change or delete one', async () => {
    await assertSucceeds(getDocs(collection(visitor(), `briefs/${ID}/answers`)));
    for (const db of [patient(), anonymous()]) {
      await assertFails(updateDoc(doc(db, `briefs/${ID}/answers/a1`), { ct: bytes(8) }));
      await assertFails(deleteDoc(doc(db, `briefs/${ID}/answers/a1`)));
    }
  });
});
