// Registry ingestion (architecture §7.1): nightly, plus an admin-triggered run from the console.
// Deterministic; no AI (ADR-01).
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db } from './admin.js';
import { firestoreRegistryStore } from './ingest/firestoreStore.js';
import { fetchJsonWithRetry } from './ingest/http.js';
import { runIngest, type IngestReport } from './ingest/run.js';

const RUN_OPTIONS = { timeoutSeconds: 1800, memory: '1GiB', maxInstances: 1 } as const;

async function ingestOnce(): Promise<IngestReport> {
  const report = await runIngest({
    fetchJson: (url) => fetchJsonWithRetry(url),
    store: firestoreRegistryStore(db()),
    now: () => new Date(),
  });
  // Counts and codes only: registry data is public, but logs stay content-free (§16).
  logger.info('ingest_complete', {
    runId: report.runId,
    complete: report.complete,
    pages: report.pages,
    fetched: report.fetched,
    ...report.counts,
    enqueued: report.enqueued,
    withdrawalsSkipped: report.withdrawalsSkipped,
    errors: report.errors,
  });
  return report;
}

/** Nightly: pull in-scope studies into `registry` and queue new or amended ones for compilation. */
export const ingestRegistry = onSchedule(
  { schedule: 'every day 02:00', timeZone: 'America/New_York', retryCount: 0, ...RUN_OPTIONS },
  async () => {
    await ingestOnce();
  },
);

/** The same run on demand, for admins in the console. App Check enforced. */
export const runIngestNow = onCall({ enforceAppCheck: true, ...RUN_OPTIONS }, async (req) => {
  if (req.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'Admins only.');
  const r = await ingestOnce();
  return {
    runId: r.runId,
    complete: r.complete,
    counts: r.counts,
    enqueued: r.enqueued,
    withdrawalsSkipped: r.withdrawalsSkipped,
    errors: r.errors,
  };
});
