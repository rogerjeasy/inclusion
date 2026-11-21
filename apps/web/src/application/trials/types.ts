// The compiled trial list on this device (architecture §7.1, ADR-03). Every person in scope
// downloads the same bundle, so fetching it reveals nothing about them (PRV-06); after that,
// screening reads it offline.
import type { CriteriaProgram } from '../../domain';

/** /bundles/oncology-us.json, written by buildBundle next to each bundle. */
export interface BundleManifest {
  readonly scope: string;
  readonly version: number;
  readonly path: string;
  /** SHA-256 (hex) of the bundle bytes as downloaded and decompressed. */
  readonly sha256: string;
  readonly bytes: number;
  readonly trials: number;
  readonly schemaVersion: string;
  readonly namedQuery: string;
  readonly builtAt: string;
  /** Signing key (TRI-11), e.g. `kms-p256-v1`. Absent on an unsigned (development) manifest. */
  readonly keyId?: string;
  /** Base64 DER ECDSA P-256 / SHA-256 signature over `manifestMessage(manifest)`. */
  readonly signature?: string;
}

/** What this device has loaded. Public data: the same for everyone. */
export interface InstalledBundle {
  readonly version: number;
  readonly sha256: string;
  readonly trials: number;
  readonly namedQuery: string;
  readonly builtAt: string;
}

/** `notPublished`: the server has no trial list yet (404), which is not the person's connection. */
export type TrialsUnavailable = 'offline' | 'notPublished' | 'invalid' | 'schema';

export type TrialsSync =
  | {
      readonly status: 'ready';
      readonly bundle: InstalledBundle;
      /** A newer bundle was downloaded during this sync. */
      readonly updated: boolean;
      /** Older than `bundle_max_age_days`: show the staleness banner. */
      readonly stale: boolean;
    }
  | { readonly status: 'unavailable'; readonly reason: TrialsUnavailable };

/** Implemented in src/infra/bundle (Firestore bundle + persistent cache). */
export interface TrialsPort {
  /** Checks the manifest, downloads and verifies a newer bundle, and loads it. Never throws. */
  sync(): Promise<TrialsSync>;
  /** The compiled trials of the loaded bundle, read from the local cache only. */
  programs(): Promise<readonly CriteriaProgram[]>;
  /** Daily Pulse: the triage-program-1 in the loaded bundle (unvalidated), or null. Never throws. */
  triageProgram?(): Promise<unknown>;
}
