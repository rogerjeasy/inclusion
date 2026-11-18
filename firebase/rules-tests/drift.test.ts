// Firestore rules: the compiler drift monitor (OPS-07). Run with `pnpm test:rules`.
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
const PROBE = {
  nctId: 'NCT99100001',
  day: '2026-11-18',
  sourceHash: 'sha256:x',
  compilerVersion: '2026.11.3',
};
const candidate = (over: Record<string, unknown> = {}) => ({
  ...PROBE,
  model: 'gemini-4-argon',
  program: { nctId: 'NCT99100001', hard: [] },
  createdBy: 'admin-1',
  createdAt: serverTimestamp(),
  ...over,
});
const write = (db: ReturnType<typeof admin>, id: string, data: Record<string, unknown>) =>
  setDoc(doc(db, `driftCandidates/${id}`), data);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-inclusion',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'driftProbes/NCT99100001'), PROBE);
    await setDoc(doc(ctx.firestore(), 'driftReports/day-2026-11-18'), { sampled: 1 });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('drift probes and reports', () => {
  it('are readable by staff only and written by no client', async () => {
    for (const path of ['driftProbes/NCT99100001', 'driftReports/day-2026-11-18']) {
      await assertSucceeds(getDoc(doc(reviewer(), path)));
      await assertFails(getDoc(doc(patient(), path)));
      await assertFails(setDoc(doc(admin(), path), { sampled: 99 }));
      await assertFails(deleteDoc(doc(admin(), path)));
    }
    await assertSucceeds(getDocs(collection(admin(), 'driftReports')));
  });
});

describe('driftCandidates (one recompile per probe)', () => {
  it('lets an admin write the recompile of a queued probe', async () => {
    await assertSucceeds(write(admin(), 'NCT99100001', candidate()));
    await assertSucceeds(getDoc(doc(reviewer(), 'driftCandidates/NCT99100001')));
  });

  it('refuses a recompile without a probe, or for another day, record or prompt version', async () => {
    await assertFails(
      write(
        admin(),
        'NCT99100002',
        candidate({ nctId: 'NCT99100002', program: { nctId: 'NCT99100002' } }),
      ),
    );
    await assertFails(write(admin(), 'NCT99100001', candidate({ day: '2026-11-19' })));
    await assertFails(write(admin(), 'NCT99100001', candidate({ sourceHash: 'sha256:y' })));
    await assertFails(write(admin(), 'NCT99100001', candidate({ compilerVersion: '2026.11.1' })));
  });

  it('refuses forged authors, timestamps, extra fields, reviewers, and a second write', async () => {
    await assertFails(write(admin(), 'NCT99100001', candidate({ createdBy: 'admin-2' })));
    await assertFails(
      write(admin(), 'NCT99100001', candidate({ createdAt: Timestamp.fromMillis(0) })),
    );
    await assertFails(write(admin(), 'NCT99100001', { ...candidate(), agreement: 1 }));
    await assertFails(write(reviewer(), 'NCT99100001', candidate({ createdBy: 'rev-1' })));
    await assertSucceeds(write(admin(), 'NCT99100001', candidate()));
    await assertFails(write(admin(), 'NCT99100001', candidate()));
    await assertFails(updateDoc(doc(admin(), 'driftCandidates/NCT99100001'), { model: 'x' }));
  });
});
