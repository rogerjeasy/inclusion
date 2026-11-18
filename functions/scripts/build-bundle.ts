// Operator run of buildBundle (architecture §7.1): the same code the weekly Cloud Function runs
// (functions/src/bundle/build.ts), executed once with operator credentials. Builds the bundle from
// every PUBLISHED trial, uploads it with its SHA-256, signs the manifest with the Cloud KMS key
// (TRI-11: the operator needs cloudkms.cryptoKeyVersions.useToSign, which project Owners hold),
// points the manifest at it, pings the topic.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/functions exec tsx scripts/build-bundle.ts
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { buildBundleOnce } from '../src/bundle/build.ts';
import { keyVersionName, kmsSigner } from '../src/bundle/sign.ts';

const project = process.env.PROJECT ?? 'inclusion-2fd28';
const credential = applicationDefault();
const app = initializeApp({ credential, projectId: project });
const report = await buildBundleOnce(
  getFirestore(app),
  getStorage(app).bucket(`${project}-bundles`),
  getMessaging(app),
  new Date(),
  kmsSigner({
    versionName: keyVersionName(project),
    accessToken: async () => (await credential.getAccessToken()).access_token,
    fetch: (url, init) => fetch(url, init),
  }),
);
console.log(report);
process.exit(0);
