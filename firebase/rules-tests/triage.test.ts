// Firestore rules: the Daily Pulse triage program pipeline. Run with `pnpm test:rules`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;

const admin = () => env.authenticatedContext('admin-1', { admin: true }).firestore();
const reviewer = () => env.authenticatedContext('rev-1', { reviewer: true }).firestore();
const patient = () => env.authenticatedContext('alice').firestore();

const candidate = (revision = 2, extra: Record<string, unknown> = {}) => ({
  revision,
  compilerVersion: 'triage-compiler-1',
  model: 'gemini-test',
  program: { programVersion: 'triage-program-1', revision, rules: [] },
  createdBy: 'admin-1',
  createdAt: serverTimestamp(),
  ...extra,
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
    await setDoc(doc(db, 'triagePrograms/current'), { status: 'CURRENT', revision: 1 });
    await setDoc(doc(db, 'triageReview/r9'), { status: 'OPEN' });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('triageCandidates', () => {
  it('lets an admin write one well-formed candidate per revision', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'triageCandidates/r2'), candidate()));
  });

  it('refuses a mismatched id, an extra field, another author, or a non-admin', async () => {
    await assertFails(setDoc(doc(admin(), 'triageCandidates/r3'), candidate(2)));
    await assertFails(setDoc(doc(admin(), 'triageCandidates/r2'), candidate(2, { note: 'x' })));
    await assertFails(
      setDoc(doc(admin(), 'triageCandidates/r2'), candidate(2, { createdBy: 'someone' })),
    );
    await assertFails(setDoc(doc(reviewer(), 'triageCandidates/r2'), candidate()));
    await assertFails(setDoc(doc(patient(), 'triageCandidates/r2'), candidate()));
  });

  it('never lets a candidate be rewritten or deleted', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'triageCandidates/r2'), candidate()));
    await assertFails(updateDoc(doc(admin(), 'triageCandidates/r2'), { model: 'other' }));
    await assertFails(deleteDoc(doc(admin(), 'triageCandidates/r2')));
  });
});

describe.each(['triagePrograms/current', 'triageReview/r9'])('%s', (path) => {
  it('lets staff read and hides it from patients', async () => {
    await assertSucceeds(getDoc(doc(reviewer(), path)));
    await assertFails(getDoc(doc(patient(), path)));
  });

  it('lets no client write it (only validateTriage does)', async () => {
    await assertFails(setDoc(doc(admin(), path), { status: 'CURRENT' }));
    await assertFails(deleteDoc(doc(admin(), path)));
  });
});
