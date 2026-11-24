// Firestore rules: Report a problem (OPS-02). Run with `pnpm test:rules`.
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

const admin = () => env.authenticatedContext('admin-1', { admin: true }).firestore();
const reviewer = () => env.authenticatedContext('rev-1', { reviewer: true }).firestore();
const patient = () => env.authenticatedContext('alice').firestore();
// The demo signs in anonymously: an anonymous user counts as signed in.
const demo = () =>
  env.authenticatedContext('demo-1', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const visitor = () => env.unauthenticatedContext().firestore();
const report = (over: Record<string, unknown> = {}) => ({
  nctId: 'NCT01234567',
  category: 'RULE',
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
    await setDoc(doc(ctx.firestore(), 'problemReports/r1'), {
      nctId: 'NCT01234567',
      category: 'SITE',
      createdAt: Timestamp.now(),
    });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('problemReports', () => {
  it('lets a signed-in user (an account or a demo) file a well-formed report', async () => {
    await assertSucceeds(addDoc(collection(demo(), 'problemReports'), report()));
    await assertSucceeds(
      addDoc(
        collection(patient(), 'problemReports'),
        report({ category: 'OTHER', comment: 'The site phone number is wrong.' }),
      ),
    );
  });

  it('rejects a report from someone who is not signed in', async () => {
    await assertFails(addDoc(collection(visitor(), 'problemReports'), report()));
    await assertFails(setDoc(doc(visitor(), 'problemReports/r2'), report()));
  });

  it('rejects anything but a trial ID, a known category and a short comment', async () => {
    const db = patient();
    const bad = [
      report({ nctId: 'not-a-trial' }),
      report({ category: 'MEDICAL' }),
      report({ comment: 'x'.repeat(501) }),
      report({ createdAt: Timestamp.fromMillis(0) }),
      report({ facts: { her2_status: 'LOW' } }),
      report({ status: 'RESOLVED' }),
      { nctId: 'NCT01234567', createdAt: serverTimestamp() },
    ];
    for (const b of bad) await assertFails(addDoc(collection(db, 'problemReports'), b));
  });

  it('lets staff read the reports, and no one else', async () => {
    await assertSucceeds(getDoc(doc(reviewer(), 'problemReports/r1')));
    await assertSucceeds(getDocs(collection(admin(), 'problemReports')));
    await assertFails(getDoc(doc(patient(), 'problemReports/r1')));
    await assertFails(getDocs(collection(visitor(), 'problemReports')));
  });

  it('lets no client change or delete a report (decisions go through the callable)', async () => {
    for (const db of [admin(), reviewer(), patient()]) {
      await assertFails(updateDoc(doc(db, 'problemReports/r1'), { status: 'DISMISSED' }));
      await assertFails(deleteDoc(doc(db, 'problemReports/r1')));
    }
  });
});
