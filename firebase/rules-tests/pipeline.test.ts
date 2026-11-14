// Firestore rules: the public trial pipeline (registry, ingestion reports). Run with `pnpm test:rules`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, deleteDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;

const admin = () => env.authenticatedContext('admin-1', { admin: true }).firestore();
const reviewer = () => env.authenticatedContext('rev-1', { reviewer: true }).firestore();
const patient = () => env.authenticatedContext('alice').firestore();
const visitor = () => env.unauthenticatedContext().firestore();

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
    await setDoc(doc(db, 'registry/NCT99100001'), {
      nctId: 'NCT99100001',
      scopeStatus: 'IN_SCOPE',
    });
    await setDoc(doc(db, 'ingestRuns/run-1'), { complete: true });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe.each(['registry/NCT99100001', 'ingestRuns/run-1'])('%s', (path) => {
  const coll = path.split('/')[0] ?? '';

  it('lets staff read', async () => {
    await assertSucceeds(getDoc(doc(admin(), path)));
    await assertSucceeds(getDoc(doc(reviewer(), path)));
    await assertSucceeds(getDocs(collection(reviewer(), coll)));
  });

  it('hides it from patients and visitors', async () => {
    await assertFails(getDoc(doc(patient(), path)));
    await assertFails(getDoc(doc(visitor(), path)));
  });

  it('lets no client write, not even an admin (only Cloud Functions do)', async () => {
    await assertFails(setDoc(doc(admin(), path), { x: 1 }));
    await assertFails(deleteDoc(doc(admin(), path)));
    await assertFails(setDoc(doc(reviewer(), `${coll}/new`), { x: 1 }));
  });
});
