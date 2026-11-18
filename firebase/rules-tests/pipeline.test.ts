// Firestore rules: the public trial pipeline (registry, ingestion reports). Run with `pnpm test:rules`.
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
    await setDoc(doc(db, 'trials/NCT99100001'), { status: 'PUBLISHED' });
    await setDoc(doc(db, 'reviewQueue/NCT99100001'), { status: 'OPEN' });
    await setDoc(doc(db, 'publishedPrograms/NCT99100001'), { shippedIn: 5, hard: [] });
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe.each([
  'registry/NCT99100001',
  'ingestRuns/run-1',
  'trials/NCT99100001',
  'reviewQueue/NCT99100001',
  'publishedPrograms/NCT99100001',
])('%s', (path) => {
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

describe('compileQueue (console leases)', () => {
  const at = (ms: number) => Timestamp.fromMillis(Date.now() + ms);
  const seed = (data: Record<string, unknown>) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'compileQueue/NCT99100001'), {
        nctId: 'NCT99100001',
        reason: 'NEW',
        sourceHash: 'sha256:x',
        attempts: 0,
        enqueuedAt: Timestamp.now(),
        leasedBy: null,
        leaseUntil: null,
        ...data,
      });
    });
  const lease = (db: ReturnType<typeof admin>, extra: Record<string, unknown> = {}) =>
    updateDoc(doc(db, 'compileQueue/NCT99100001'), {
      leasedBy: 'admin-1',
      leaseUntil: at(5 * 60_000),
      attempts: 1,
      lastAttemptAt: serverTimestamp(),
      ...extra,
    });

  it('lets an admin lease a free item, then delete it', async () => {
    await seed({});
    await assertSucceeds(lease(admin()));
    await assertSucceeds(deleteDoc(doc(admin(), 'compileQueue/NCT99100001')));
  });

  it('refuses to take over another admin’s live lease', async () => {
    await seed({ leasedBy: 'admin-2', leaseUntil: at(60_000), attempts: 0 });
    await assertFails(lease(admin()));
  });

  it('allows taking an expired lease', async () => {
    await seed({ leasedBy: 'admin-2', leaseUntil: at(-60_000), attempts: 0 });
    await assertSucceeds(lease(admin()));
  });

  it('only lets lease fields change, and only by one attempt', async () => {
    await seed({});
    await assertFails(lease(admin(), { sourceHash: 'sha256:forged' }));
    await assertFails(lease(admin(), { attempts: 5 }));
    await assertFails(lease(admin(), { leasedBy: 'someone-else' }));
    await assertFails(lease(admin(), { leaseUntil: at(30 * 24 * 3600_000) }));
    await assertFails(lease(admin(), { lastAttemptAt: Timestamp.fromMillis(0) }));
  });

  it('denies reviewers, patients and creating items', async () => {
    await seed({});
    await assertFails(lease(reviewer()));
    await assertFails(getDoc(doc(patient(), 'compileQueue/NCT99100001')));
    await assertFails(setDoc(doc(admin(), 'compileQueue/NCT99100002'), { nctId: 'NCT99100002' }));
  });
});

describe('candidates (console compile output)', () => {
  const candidate = (over: Record<string, unknown> = {}) => ({
    nctId: 'NCT99100001',
    sourceHash: 'sha256:x',
    compilerVersion: '2026.11.1',
    model: 'gemini-4-argon',
    pass: 'A',
    program: { nctId: 'NCT99100001', hard: [] },
    issues: [],
    createdBy: 'admin-1',
    createdAt: serverTimestamp(),
    ...over,
  });
  const write = (db: ReturnType<typeof admin>, data: Record<string, unknown>) =>
    setDoc(doc(db, 'candidates/NCT99100001'), data);

  it('lets an admin write a well-formed candidate that staff can read', async () => {
    await assertSucceeds(write(admin(), candidate()));
    await assertSucceeds(getDoc(doc(reviewer(), 'candidates/NCT99100001')));
    await assertFails(getDoc(doc(patient(), 'candidates/NCT99100001')));
  });

  it('rejects forged authors, timestamps, IDs and extra fields', async () => {
    await assertFails(write(admin(), candidate({ createdBy: 'admin-2' })));
    await assertFails(write(admin(), candidate({ createdAt: Timestamp.fromMillis(0) })));
    await assertFails(write(admin(), candidate({ nctId: 'NCT99100009' })));
    await assertFails(write(admin(), candidate({ program: { nctId: 'NCT99100009' } })));
    await assertFails(write(admin(), { ...candidate(), review: { status: 'AUTO_ACCEPTED' } }));
  });

  it('denies reviewers writing and anyone deleting', async () => {
    await assertFails(write(reviewer(), candidate({ createdBy: 'rev-1' })));
    await assertSucceeds(write(admin(), candidate()));
    await assertFails(deleteDoc(doc(admin(), 'candidates/NCT99100001')));
  });

  it('accepts a double-compiled candidate only with pass B of the same trial (gate G4)', async () => {
    const passB = { nctId: 'NCT99100001', hard: [] };
    await assertSucceeds(write(admin(), candidate({ pass: 'AB', programB: passB })));
    await assertFails(write(admin(), candidate({ pass: 'AB' })));
    await assertFails(write(admin(), candidate({ pass: 'AB', programB: 'not a program' })));
    await assertFails(
      write(admin(), candidate({ pass: 'AB', programB: { nctId: 'NCT99100009', hard: [] } })),
    );
    await assertFails(write(admin(), candidate({ pass: 'A', programB: passB })));
    await assertFails(write(admin(), candidate({ pass: 'B' })));
  });
});
