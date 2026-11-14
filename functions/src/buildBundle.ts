// Bundle builds: weekly, and on demand from the console (architecture §7.1). No AI (ADR-01).
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { adminApp, db } from './admin.js';
import { buildBundleOnce, type BuildReport } from './bundle/build.js';

export const bundleBucketName = () => `${process.env.GCLOUD_PROJECT ?? 'inclusion-2fd28'}-bundles`;

const OPTIONS = { timeoutSeconds: 900, memory: '2GiB', maxInstances: 1 } as const;

async function buildOnce(): Promise<BuildReport> {
  const database = db();
  const report = await buildBundleOnce(
    database,
    getStorage(adminApp()).bucket(bundleBucketName()),
    getMessaging(adminApp()),
    new Date(),
  );
  logger.info('bundle_built', { ...report });
  return report;
}

/** Weekly build (Mondays 03:00 New York), after a night of ingestion and a week of compiling. */
export const buildBundle = onSchedule(
  { schedule: 'every monday 03:00', timeZone: 'America/New_York', retryCount: 0, ...OPTIONS },
  async () => {
    await buildOnce();
  },
);

export const buildBundleNow = onCall({ enforceAppCheck: true, ...OPTIONS }, async (req) => {
  if (req.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'Admins only.');
  return buildOnce();
});
