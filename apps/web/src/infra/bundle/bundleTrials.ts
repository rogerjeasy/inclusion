// The trial bundle manager (architecture §6.3, §7.1): fetch the manifest, check its signature
// (TRI-11), download a newer bundle, verify its length and SHA-256 against the authenticated
// manifest, load it into the local cache, and read programs back offline.
// The network, storage and Firestore pieces are injected, so the decisions are unit-tested.
// Both downloads are Public requests, recorded in the privacy ledger by the fetch wrapper
// (firestoreTrials.ts).
import {
  type BundleManifest,
  installedFrom,
  isStale,
  MANIFEST_PATH,
  parseInstalled,
  parseManifest,
  planSync,
  type InstalledBundle,
  type TrialsPort,
  type TrialsSync,
  type TrialsUnavailable,
} from '../../application';
import type { CriteriaProgram } from '../../domain';

export interface BundleIO {
  /** GET a same-origin path. Rejects on network failure. */
  fetch(path: string, init: { cache: RequestCache }): Promise<Response>;
  sha256Hex(bytes: ArrayBuffer): Promise<string>;
  /** Signature policy (signature.ts): false means the manifest is not trusted and nothing loads. */
  verifyManifest(manifest: BundleManifest): Promise<boolean>;
  /** Loads verified bundle bytes into the Firestore cache. */
  load(bytes: ArrayBuffer): Promise<void>;
  /** Reads the named query's documents from the cache only. */
  read(namedQuery: string): Promise<readonly unknown[]>;
  getInstalled(): string | null;
  setInstalled(value: string): void;
  now(): Date;
  /** Remote Config `bundle_max_age_days`; the built-in default when absent. */
  maxAgeDays?(): number;
}

export const INSTALLED_KEY = 'inclusion.trialBundle';

function looksLikeProgram(v: unknown): v is CriteriaProgram {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.nctId === 'string' &&
    Array.isArray(p.hard) &&
    Array.isArray(p.soft) &&
    Array.isArray(p.sites)
  );
}

export function createBundleTrials(io: BundleIO): TrialsPort {
  const installed = (): InstalledBundle | undefined => {
    try {
      const raw = io.getInstalled();
      return raw === null ? undefined : parseInstalled(JSON.parse(raw));
    } catch {
      return undefined;
    }
  };

  const ready = (bundle: InstalledBundle, updated: boolean): TrialsSync => ({
    status: 'ready',
    bundle,
    updated,
    stale: isStale(bundle.builtAt, io.now(), io.maxAgeDays?.()),
  });

  return {
    async sync(): Promise<TrialsSync> {
      const current = installed();
      const fallback = (reason: TrialsUnavailable): TrialsSync =>
        current === undefined ? { status: 'unavailable', reason } : ready(current, false);

      let manifest;
      try {
        const res = await io.fetch(MANIFEST_PATH, { cache: 'no-cache' });
        if (res.status === 404) return fallback('notPublished');
        if (!res.ok) return fallback('offline');
        manifest = parseManifest(await res.json());
      } catch {
        return fallback('offline');
      }
      if (manifest === undefined) return fallback('invalid');
      // A manifest that fails the signature policy is rejected before anything else is trusted.
      if (!(await io.verifyManifest(manifest).catch(() => false))) return fallback('invalid');

      const plan = planSync(current, manifest);
      if (plan === 'REJECT_SCHEMA') return fallback('schema');
      if (plan === 'KEEP' && current !== undefined) return ready(current, false);

      let bytes: ArrayBuffer;
      try {
        const res = await io.fetch(manifest.path, { cache: 'default' });
        if (!res.ok) return fallback('offline');
        bytes = await res.arrayBuffer();
      } catch {
        return fallback('offline');
      }
      // Integrity: only the exact bytes buildBundle published are ever loaded.
      if (bytes.byteLength !== manifest.bytes || (await io.sha256Hex(bytes)) !== manifest.sha256) {
        return fallback('invalid');
      }
      try {
        await io.load(bytes);
      } catch {
        return fallback('invalid');
      }
      const next = installedFrom(manifest);
      io.setInstalled(JSON.stringify(next));
      return ready(next, true);
    },

    async programs(): Promise<readonly CriteriaProgram[]> {
      const current = installed();
      if (current === undefined) return [];
      const docs = await io.read(current.namedQuery);
      return docs
        .map((d) =>
          typeof d === 'object' && d !== null ? (d as { program?: unknown }).program : undefined,
        )
        .filter(looksLikeProgram);
    },

    // Daily Pulse: the newest published triage-program-1 rides in the same bundle (named query
    // TRIAGE_QUERY in functions/src/bundle/paths.ts). Unvalidated here; the application checks it.
    async triageProgram(): Promise<unknown> {
      if (installed() === undefined) return null;
      try {
        const docs = await io.read(TRIAGE_QUERY);
        const first = docs[0];
        return typeof first === 'object' && first !== null
          ? ((first as { program?: unknown }).program ?? null)
          : null;
      } catch {
        return null;
      }
    },
  };
}

/** The bundle's named query for the triage program (functions/src/bundle/paths.ts). */
export const TRIAGE_QUERY = 'oncology-us-triage';
