// Admin SDK handles, initialized once per instance. Functions run with the default service account;
// no key file is ever read (AGENTS.md §1.5).
import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const DEFAULT_APP = '[DEFAULT]';

/**
 * The default app. firebase-functions creates its own *named* app to decode Firestore trigger
 * events, so "some app exists" does not mean the default one does: check by name.
 */
export function adminApp(apps: readonly App[] = getApps()): App {
  return apps.find((a) => a.name === DEFAULT_APP) ?? initializeApp();
}

export function db(): Firestore {
  return getFirestore(adminApp());
}
