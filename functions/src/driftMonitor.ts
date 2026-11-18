// Compiler drift monitor (OPS-07). Off unless Remote Config `drift_monitor_enabled` is on, because
// each probe costs one AI Logic call in the console. The hard cap is enforced server-side: at most
// DRIFT_HARD_CAP probes a day, sampled once a day, and the rules accept exactly one recompile per
// probe. Deterministic work only here: sampling and diffing (no model calls, ADR-01).
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import { runGates } from '@inclusion/trials/gates';
import type { CriteriaProgram1 } from '@inclusion/trials';
import { db } from './admin.js';
import { DRIFT_HARD_CAP, serverConfig, type ServerConfig } from './config.js';
import { dayOf } from './counters/counters.js';
import {
  DRIFT_CANDIDATES,
  DRIFT_PROBES,
  DRIFT_REPORTS,
  driftReportId,
  driftResult,
  sampleForDrift,
} from './drift/drift.js';
import { readRegistry, TRIALS } from './validate/firestore.js';

export interface SampleOutcome {
  readonly enabled: boolean;
  readonly day: string;
  readonly sampled: number;
}

/** Queues today's probes, once a day. Yesterday's unchecked probes expire. */
export async function sampleOnce(
  database: Firestore,
  now: Date,
  config: Pick<ServerConfig, 'driftMonitorEnabled' | 'driftSampleSize'>,
): Promise<SampleOutcome> {
  const day = dayOf(now);
  if (!config.driftMonitorEnabled) return { enabled: false, day, sampled: 0 };
  const reportRef = database.collection(DRIFT_REPORTS).doc(driftReportId(day));
  const existing = await reportRef.get();
  if (existing.exists) return { enabled: true, day, sampled: Number(existing.get('sampled') ?? 0) };

  const batch = database.batch();
  for (const old of (await database.collection(DRIFT_PROBES).get()).docs) batch.delete(old.ref);
  const published = await database
    .collection(TRIALS)
    .where('status', '==', 'PUBLISHED')
    .select('sourceHash', 'compilerVersion')
    .get();
  const sample = sampleForDrift(
    published.docs.map((d) => ({
      nctId: d.id,
      sourceHash: String(d.get('sourceHash') ?? ''),
      compilerVersion: String(d.get('compilerVersion') ?? ''),
    })),
    day,
    Math.min(config.driftSampleSize, DRIFT_HARD_CAP),
  );
  for (const t of sample) {
    batch.set(database.collection(DRIFT_PROBES).doc(t.nctId), {
      ...t,
      day,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  batch.set(reportRef, {
    day,
    sampled: sample.length,
    checked: 0,
    drifted: 0,
    stale: 0,
    agreementSum: 0,
    items: {},
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { enabled: true, day, sampled: sample.length };
}

/** Nightly, after ingestion (02:00) and before the weekly bundle build (Monday 03:00). */
export const driftSample = onSchedule(
  {
    schedule: 'every day 04:00',
    timeZone: 'America/New_York',
    retryCount: 0,
    memory: '512MiB',
    maxInstances: 1,
  },
  async () => {
    logger.info('drift_sample', { ...(await sampleOnce(db(), new Date(), await serverConfig())) });
  },
);

/** The same, on demand for admins in the console (still once a day, still behind the switch). */
export const driftSampleNow = onCall(
  { enforceAppCheck: true, memory: '512MiB', maxInstances: 1 },
  async (req) => {
    if (req.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'Admins only.');
    return sampleOnce(db(), new Date(), await serverConfig());
  },
);

export type DriftCheck = 'NO_PROBE' | 'INVALID' | 'STALE' | 'DRIFTED' | 'STABLE';

/** Compares one recompile with the published program and adds it to the day's report. */
export async function checkDriftOnce(
  database: Firestore,
  id: string,
  candidate: Record<string, unknown> | undefined,
): Promise<DriftCheck> {
  const probeRef = database.collection(DRIFT_PROBES).doc(id);
  const cleanup = database.batch();
  cleanup.delete(probeRef);
  cleanup.delete(database.collection(DRIFT_CANDIDATES).doc(id));

  const probe = (await probeRef.get()).data();
  if (candidate === undefined || probe === undefined || candidate.day !== probe.day) {
    await cleanup.commit();
    return 'NO_PROBE';
  }
  const day = String(probe.day);
  const reportRef = database.collection(DRIFT_REPORTS).doc(driftReportId(day));
  // The console wrote this program: never trust its shape.
  if (!validateCriteriaProgram(candidate.program).ok || candidate.program === undefined) {
    cleanup.set(reportRef, { invalid: FieldValue.increment(1) }, { merge: true });
    await cleanup.commit();
    return 'INVALID';
  }
  const [trial, registry] = await Promise.all([
    database.collection(TRIALS).doc(id).get(),
    readRegistry(database, id),
  ]);
  const published = trial.get('program') as CriteriaProgram1 | undefined;
  const unchanged =
    trial.get('status') === 'PUBLISHED' &&
    published !== undefined &&
    trial.get('sourceHash') === probe.sourceHash &&
    registry?.sourceHash === probe.sourceHash;
  if (!unchanged || registry === undefined || published === undefined) {
    // The record moved since sampling: nothing to learn about the model.
    cleanup.set(
      reportRef,
      { stale: FieldValue.increment(1), items: { [id]: { nctId: id, stale: true } } },
      { merge: true },
    );
    await cleanup.commit();
    return 'STALE';
  }
  // Compared as it would have been published: ungrounded items dropped by G3.
  const recompiled = runGates({
    program: candidate.program as CriteriaProgram1,
    issues: [],
    study: registry.study,
  }).program;
  const result = driftResult(published, recompiled, String(candidate.model ?? ''));
  cleanup.set(
    reportRef,
    {
      checked: FieldValue.increment(1),
      drifted: FieldValue.increment(result.drifted ? 1 : 0),
      agreementSum: FieldValue.increment(result.agreement),
      items: { [id]: result },
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await cleanup.commit();
  return result.drifted ? 'DRIFTED' : 'STABLE';
}

export const checkDrift = onDocumentCreated(
  { document: `${DRIFT_CANDIDATES}/{id}`, memory: '512MiB', retry: false },
  async (event) => {
    const outcome = await checkDriftOnce(db(), event.params.id, event.data?.data());
    logger.info('drift_checked', { outcome });
  },
);
