// Shared setup for operator scripts that call Firebase AI Logic and read or write the project:
// the client app with App Check (client.ts) plus the Admin SDK (operator credentials).
import { applicationDefault, initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { env } from './client.ts';

export { clientApp, env, repo, Usage } from './client.ts';

const project = env('VITE_FIREBASE_PROJECT_ID');
const admin = initAdmin({ credential: applicationDefault(), projectId: project });
export const db = getFirestore(admin);
export const bundleBucket = () => getStorage(admin).bucket(`${project}-bundles`);
