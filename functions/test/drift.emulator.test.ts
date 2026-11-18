// Runs only against the Firestore emulator (FIRESTORE_EMULATOR_HOST): `pnpm test:bundle`.
import { readFileSync } from 'node:fs';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  parsePage,
  projectStudy,
  registryText,
  sourceHash,
  type RegistryStudy,
} from '@inclusion/trials';
import { checkDriftOnce, sampleOnce } from '../src/driftMonitor.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST !== undefined;
const page = parsePage(
  JSON.parse(
    readFileSync(
      new URL('../../packages/trials/test/fixtures/ctgov-page.json', import.meta.url),
      'utf8',
    ),
  ),
);
const study = projectStudy(page.studies[0] ?? {}) as RegistryStudy;
const NOW = new Date('2026-11-18T09:00:00Z');
const template = JSON.parse(
  readFileSync(
    new URL('../../packages/conformance/fixtures/NCT99000001.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;
const ON = { driftMonitorEnabled: true, driftSampleSize: 5 };

describe.runIf(enabled)('drift monitor (emulator)', () => {
  let app: App;
  let db: Firestore;
  let hash: string;
  const program = () => ({
    ...template,
    nctId: study.nctId,
    compilerVersion: '2026.11.3',
    sourceHash: hash,
    scope: ['BREAST'],
    burden: [],
    hard: [
      {
        id: 'h1',
        kind: 'INCLUSION',
        key: true,
        span: 'Age >= 18 years',
        op: 'gte',
        fact: 'age_years',
        value: 18,
      },
    ],
    soft: [],
  });

  beforeAll(async () => {
    app = initializeApp({ projectId: 'demo-inclusion' }, 'drift-test');
    // Its own database: the bundle test runs alongside and counts every published trial.
    db = getFirestore(app, 'drift-test');
    hash = await sourceHash(study);
    expect(registryText(study)).toContain('Age >= 18 years');
    await db
      .doc(`registry/${study.nctId}`)
      .set({ study, sourceHash: hash, scopeStatus: 'IN_SCOPE' });
    await db.doc(`trials/${study.nctId}`).set({
      nctId: study.nctId,
      status: 'PUBLISHED',
      sourceHash: hash,
      compilerVersion: '2026.11.3',
      program: program(),
    });
  }, 30_000);

  afterAll(async () => {
    await deleteApp(app);
  });

  it('does nothing while the switch is off', async () => {
    const off = await sampleOnce(db, NOW, { driftMonitorEnabled: false, driftSampleSize: 5 });
    expect(off).toEqual({ enabled: false, day: '2026-11-18', sampled: 0 });
    expect((await db.collection('driftProbes').get()).size).toBe(0);
  });

  it('samples once a day, however often it is asked', async () => {
    expect(await sampleOnce(db, NOW, ON)).toMatchObject({ enabled: true, sampled: 1 });
    expect((await db.doc(`driftProbes/${study.nctId}`).get()).get('day')).toBe('2026-11-18');
    await db.doc(`driftProbes/${study.nctId}`).delete(); // as if already checked
    expect(await sampleOnce(db, NOW, ON)).toMatchObject({ sampled: 1 });
    expect((await db.collection('driftProbes').get()).size).toBe(0);
  });

  it('records a stable and then a drifted recompile, and consumes the probe', async () => {
    const day = '2026-11-19';
    const at = new Date(`${day}T09:00:00Z`);
    await sampleOnce(db, at, ON);
    const candidate = { day, model: 'gemini-test', program: program() };
    expect(await checkDriftOnce(db, study.nctId, candidate)).toBe('STABLE');
    expect((await db.doc(`driftProbes/${study.nctId}`).get()).exists).toBe(false);
    // A second recompile of the same probe finds nothing to check.
    expect(await checkDriftOnce(db, study.nctId, candidate)).toBe('NO_PROBE');

    const next = '2026-11-20';
    await sampleOnce(db, new Date(`${next}T09:00:00Z`), ON);
    const moved = program();
    const changed = { ...moved, hard: [{ ...moved.hard[0], value: 21 }] };
    expect(
      await checkDriftOnce(db, study.nctId, { day: next, model: 'gemini-test', program: changed }),
    ).toBe('DRIFTED');
    const report = (await db.doc(`driftReports/day-${next}`).get()).data();
    expect(report).toMatchObject({ sampled: 1, checked: 1, drifted: 1 });
    expect(report?.items?.[study.nctId]).toMatchObject({ drifted: true, changeCount: 1 });
  });

  it('refuses a recompile that is not a valid program', async () => {
    const day = '2026-11-21';
    await sampleOnce(db, new Date(`${day}T09:00:00Z`), ON);
    expect(
      await checkDriftOnce(db, study.nctId, { day, model: 'm', program: { nctId: study.nctId } }),
    ).toBe('INVALID');
    expect((await db.doc(`driftReports/day-${day}`).get()).get('invalid')).toBe(1);
  });
});
