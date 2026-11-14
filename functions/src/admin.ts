// Admin SDK handles, initialized once per instance. Functions run with the default service account;
// no key file is ever read (AGENTS.md §1.5).
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export function db(): Firestore {
  if (getApps().length === 0) initializeApp();
  return getFirestore();
}
