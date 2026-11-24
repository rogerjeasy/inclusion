// Bundle builds: weekly, and on demand from the console (architecture §7.1). No AI (ADR-01).
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { adminApp, db } from './admin.js';
import { buildBundleOnce, type BuildReport } from './bundle/build.js';
import { keyVersionName, kmsSigner, SigningError, type ManifestSigner } from './bundle/sign.js';
import { BUNDLE_BUILDER_SERVICE_ACCOUNT } from './options.js';

const project = () => process.env.GCLOUD_PROJECT ?? 'inclusion-2fd28';
export const bundleBucketName = () => `${project()}-bundles`;

const OPTIONS = {
  timeoutSeconds: 900,
  memory: '2GiB',
  maxInstances: 1,
  // The only identity with roles/cloudkms.signer on the manifest key (signing.tf).
  serviceAccount: BUNDLE_BUILDER_SERVICE_ACCOUNT,
} as const;

/** Cloud KMS through the function's own credentials (the bundle-builder account). */
export function manifestSigner(): ManifestSigner {
  const credential = adminApp().options.credential;
  return kmsSigner({
    versionName: keyVersionName(project()),
    accessToken: async () => {
      if (credential === undefined) throw new SigningError('KMS_HTTP');
      return (await credential.getAccessToken()).access_token;
    },
    fetch: (url, init) => fetch(url, init),
  });
}

async function buildOnce(): Promise<BuildReport> {
  const database = db();
  const report = await buildBundleOnce(
    database,
    getStorage(adminApp()).bucket(bundleBucketName()),
    getMessaging(adminApp()),
    new Date(),
    manifestSigner(),
  );
  logger.info('bundle_built', { ...report });
  return report;
}

/**
 * The weekly build is paused until this instant: the hackathon's judging period ends on
 * 2026-12-16, and the trial list judges screen should not change under them. An admin can still
 * publish a bundle on demand with buildBundleNow.
 */
export const SCHEDULED_BUILDS_PAUSED_UNTIL = '2026-12-17T00:00:00Z';

export const scheduledBuildPaused = (now: Date): boolean =>
  now.getTime() < Date.parse(SCHEDULED_BUILDS_PAUSED_UNTIL);

/** Weekly build (Mondays 03:00 New York), after a night of ingestion and a week of compiling. */
export const buildBundle = onSchedule(
  { schedule: 'every monday 03:00', timeZone: 'America/New_York', retryCount: 0, ...OPTIONS },
  async () => {
    if (scheduledBuildPaused(new Date())) {
      logger.info('bundle_build_paused', { until: SCHEDULED_BUILDS_PAUSED_UNTIL });
      return;
    }
    await buildOnce();
  },
);

export const buildBundleNow = onCall({ enforceAppCheck: true, ...OPTIONS }, async (req) => {
  if (req.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'Admins only.');
  return buildOnce();
});
