// Firestore rules: the Criteria Pressure Map totals (ECO-02). Run with `pnpm test:rules`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;
const PATH = 'pressure/rr-k10-ln4-v1';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-inclusion',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), PATH), { n: 60, counts: { BIOMARKER: 60 } });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('pressure totals', () => {
  it('can be read by anyone, one document at a time', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), PATH)));
    await assertSucceeds(getDoc(doc(env.authenticatedContext('alice').firestore(), PATH)));
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'pressure')));
  });

  it('cannot be written by any client, staff included', async () => {
    const people = [
      env.unauthenticatedContext().firestore(),
      env.authenticatedContext('alice').firestore(),
      env.authenticatedContext('admin-1', { admin: true }).firestore(),
    ];
    for (const db of people) {
      await assertFails(updateDoc(doc(db, PATH), { n: 1_000_000 }));
      await assertFails(setDoc(doc(db, 'pressure/other'), { n: 1 }));
    }
  });

  it('keeps the per-sender limit documents private to the server', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(getDoc(doc(db, 'pressureSenders/abc')));
    await assertFails(setDoc(doc(db, 'pressureSenders/abc'), { lastOn: '2020-01-01' }));
  });
});
