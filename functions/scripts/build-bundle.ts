// Operator run of buildBundle (architecture §7.1): the same code the weekly Cloud Function runs
// (functions/src/bundle/build.ts), executed once with operator credentials. Builds the bundle from
// every PUBLISHED trial, uploads it with its SHA-256, points the manifest at it, pings the topic.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/functions exec tsx scripts/build-bundle.ts
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { buildBundleOnce } from '../src/bundle/build.ts';

const project = process.env.PROJECT ?? 'inclusion-2fd28';
const app = initializeApp({ credential: applicationDefault(), projectId: project });
const report = await buildBundleOnce(
  getFirestore(app),
  getStorage(app).bucket(`${project}-bundles`),
  getMessaging(app),
  new Date(),
);
console.log(report);
process.exit(0);
