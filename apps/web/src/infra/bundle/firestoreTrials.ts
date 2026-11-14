// Firestore wiring for the bundle manager: a persistent local cache (IndexedDB), so a loaded
// bundle survives reloads and works offline (UX-08). Patients never query Firestore for trials;
// they only read what the bundle put in the cache (ADR-03).
import type { FirebaseApp } from 'firebase/app';
import {
  getDocsFromCache,
  initializeFirestore,
  loadBundle,
  namedQuery,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import type { TrialsPort } from '../../application';
import { createBundleTrials, INSTALLED_KEY } from './bundleTrials';

let db: Firestore | undefined;

function firestore(app: FirebaseApp): Firestore {
  db ??= initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  return db;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function createFirestoreTrials(app: FirebaseApp): TrialsPort {
  const store = firestore(app);
  return createBundleTrials({
    fetch: (path, init) => fetch(path, { ...init, credentials: 'omit' }),
    sha256Hex,
    load: async (bytes) => {
      await loadBundle(store, bytes);
    },
    read: async (name) => {
      const q = await namedQuery(store, name);
      if (q === null) return [];
      return (await getDocsFromCache(q)).docs.map((d) => d.data());
    },
    // The installed bundle's version and hash are public (identical for everyone in scope).
    getInstalled: () => {
      try {
        return localStorage.getItem(INSTALLED_KEY);
      } catch {
        return null;
      }
    },
    setInstalled: (v) => {
      try {
        localStorage.setItem(INSTALLED_KEY, v);
      } catch {
        // Private mode: the bundle is re-checked on the next visit.
      }
    },
    now: () => new Date(),
  });
}
