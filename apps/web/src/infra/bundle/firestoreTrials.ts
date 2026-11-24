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
import {
  demoPackPath,
  demoPackVersions,
  type LedgerPort,
  type TrialsPort,
} from '../../application';
import productionKeys from '@inclusion/conformance/signing/keys.json';
import { createBundleTrials, INSTALLED_KEY } from './bundleTrials';
import { createManifestVerifier, parseKeys } from './signature';

let db: Firestore | undefined;

export function firestore(app: FirebaseApp): Firestore {
  db ??= initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  return db;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function createFirestoreTrials(
  app: FirebaseApp,
  ledger?: LedgerPort,
  maxAgeDays?: () => number,
): TrialsPort {
  const store = firestore(app);
  return createBundleTrials({
    // Egress call site (architecture §6.3): both downloads are Public and identical for everyone.
    fetch: async (path, init) => {
      const res = await fetch(path, { ...init, credentials: 'omit' });
      const bytesIn = Number(res.headers.get('content-length') ?? 0) || 0;
      void ledger?.append({
        host: location.host,
        purpose: path.endsWith('.json') ? 'TRIAL_LIST_CHECK' : 'TRIAL_LIST_DOWNLOAD',
        bytesOut: 0,
        bytesIn,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      });
      return res;
    },
    sha256Hex,
    // Production keys only (the conformance test key is never trusted). Without a key, only the
    // dev server accepts an unsigned manifest; a release build without a key fails to build.
    verifyManifest: createManifestVerifier(parseKeys(productionKeys), {
      allowUnsigned: import.meta.env.DEV,
    }),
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
    ...(maxAgeDays && { maxAgeDays }),
  });
}

/**
 * The public demo pack for a bundle version (answers prepared in advance for the synthetic demo
 * patients). The same file for everyone, cached in memory. When this trial list has no pack yet,
 * the newest pack of the few lists before it is used: its answers are keyed by question text, so
 * they still answer every unchanged question. Null when none is published.
 */
export function createDemoPackFetcher(
  ledger?: LedgerPort,
): (bundleVersion: number) => Promise<unknown> {
  const files = new Map<number, Promise<unknown>>();
  const one = (version: number): Promise<unknown> => {
    let p = files.get(version);
    if (!p) {
      p = (async () => {
        try {
          const res = await fetch(demoPackPath(version), { credentials: 'omit' });
          void ledger?.append({
            host: location.host,
            purpose: 'TRIAL_LIST_DOWNLOAD',
            bytesOut: 0,
            bytesIn: Number(res.headers.get('content-length') ?? 0) || 0,
            dataClass: 'PUBLIC',
            carriesPatientData: false,
          });
          return res.ok ? ((await res.json()) as unknown) : null;
        } catch {
          return null;
        }
      })();
      files.set(version, p);
    }
    return p;
  };
  return async (bundleVersion) => {
    for (const v of demoPackVersions(bundleVersion)) {
      const pack = await one(v);
      if (pack !== null) return pack;
    }
    return null;
  };
}
