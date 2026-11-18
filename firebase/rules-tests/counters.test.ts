// Firestore rules: routing telemetry (PRV-13) and impact counters (ECO-04). Run with `pnpm test:rules`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;

const admin = () => env.authenticatedContext('admin-1', { admin: true }).firestore();
const reviewer = () => env.authenticatedContext('rev-1', { reviewer: true }).firestore();
const patient = () => env.authenticatedContext('alice').firestore();
const demo = () =>
  env.authenticatedContext('demo-1', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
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
    await setDoc(doc(db, 'telemetry/daily-2026-11-18'), { n: 3, day: '2026-11-18' });
    await setDoc(doc(db, 'impact/totals'), { screening_run: 12, updatedOn: '2026-11-18' });
    await setDoc(doc(db, 'impact/daily-2026-11-18'), { screening_run: 2, day: '2026-11-18' });
    await setDoc(doc(db, 'counterSenders/abc'), { day: '2026-11-18', n: 1 });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('telemetry (staff only)', () => {
  it('lets staff read the daily counters', async () => {
    await assertSucceeds(getDoc(doc(admin(), 'telemetry/daily-2026-11-18')));
    await assertSucceeds(getDocs(collection(reviewer(), 'telemetry')));
  });

  it('hides them from patients, demo sessions and visitors', async () => {
    for (const db of [patient(), demo(), visitor()]) {
      await assertFails(getDoc(doc(db, 'telemetry/daily-2026-11-18')));
      await assertFails(getDocs(collection(db, 'telemetry')));
    }
  });

  it('lets no client write, staff included (only the callable does)', async () => {
    for (const db of [admin(), patient(), demo()]) {
      await assertFails(setDoc(doc(db, 'telemetry/daily-2026-11-19'), { n: 1 }));
      await assertFails(updateDoc(doc(db, 'telemetry/daily-2026-11-18'), { n: 1_000 }));
      await assertFails(deleteDoc(doc(db, 'telemetry/daily-2026-11-18')));
    }
  });
});

describe('impact counters', () => {
  it('lets anyone read the public totals', async () => {
    for (const db of [visitor(), patient(), demo()]) {
      await assertSucceeds(getDoc(doc(db, 'impact/totals')));
    }
  });

  it('keeps the daily counts and the listing for staff', async () => {
    await assertSucceeds(getDoc(doc(reviewer(), 'impact/daily-2026-11-18')));
    await assertSucceeds(getDocs(collection(admin(), 'impact')));
    await assertFails(getDoc(doc(visitor(), 'impact/daily-2026-11-18')));
    await assertFails(getDocs(collection(patient(), 'impact')));
  });

  it('lets no client write the totals or a day', async () => {
    for (const db of [admin(), patient(), visitor()]) {
      await assertFails(updateDoc(doc(db, 'impact/totals'), { screening_run: 1_000_000 }));
      await assertFails(setDoc(doc(db, 'impact/daily-2026-11-19'), { screening_run: 1 }));
    }
  });
});

describe('counterSenders (server only)', () => {
  it('is closed to everyone, staff included', async () => {
    for (const db of [admin(), patient(), visitor()]) {
      await assertFails(getDoc(doc(db, 'counterSenders/abc')));
      await assertFails(setDoc(doc(db, 'counterSenders/abc'), { day: '2020-01-01', n: 0 }));
    }
  });
});
