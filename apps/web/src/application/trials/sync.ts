// Pure decisions for the trial bundle: validate the manifest, choose what to do, judge staleness.
import { SCHEMA_VERSIONS } from '@inclusion/schema';
import type { BundleManifest, InstalledBundle } from './types';

export const EXPECTED_SCHEMA = SCHEMA_VERSIONS.facts;
/** Remote Config `bundle_max_age_days` default (architecture §15). */
export const BUNDLE_MAX_AGE_DAYS = 21;
export const MANIFEST_PATH = '/bundles/oncology-us.json';

const BUNDLE_PATH = /^\/bundles\/oncology-us-v[1-9][0-9]{0,6}\.bundle$/;
const SHA = /^[0-9a-f]{64}$/;
const NAME = /^[a-z0-9-]{1,64}$/;

const isInt = (v: unknown, min: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min;

/** Narrows an untrusted manifest. Anything off means "don't download". */
export function parseManifest(json: unknown): BundleManifest | undefined {
  if (typeof json !== 'object' || json === null) return undefined;
  const m = json as Record<string, unknown>;
  if (m.scope !== 'oncology-us') return undefined;
  if (!isInt(m.version, 1) || !isInt(m.bytes, 1) || !isInt(m.trials, 0)) return undefined;
  if (typeof m.path !== 'string' || !BUNDLE_PATH.test(m.path)) return undefined;
  if (m.path !== `/bundles/oncology-us-v${m.version}.bundle`) return undefined;
  if (typeof m.sha256 !== 'string' || !SHA.test(m.sha256)) return undefined;
  if (typeof m.schemaVersion !== 'string') return undefined;
  if (typeof m.namedQuery !== 'string' || !NAME.test(m.namedQuery)) return undefined;
  if (typeof m.builtAt !== 'string' || Number.isNaN(Date.parse(m.builtAt))) return undefined;
  return {
    scope: m.scope,
    version: m.version,
    path: m.path,
    sha256: m.sha256,
    bytes: m.bytes,
    trials: m.trials,
    schemaVersion: m.schemaVersion,
    namedQuery: m.namedQuery,
    builtAt: m.builtAt,
  };
}

export type SyncPlan = 'KEEP' | 'DOWNLOAD' | 'REJECT_SCHEMA';

/**
 * Download only a newer bundle for the schema this app understands. A manifest that points to an
 * older version (a rollback) is followed too, so a bad bundle can be withdrawn.
 */
export function planSync(
  installed: InstalledBundle | undefined,
  manifest: BundleManifest,
): SyncPlan {
  if (manifest.schemaVersion !== EXPECTED_SCHEMA) return 'REJECT_SCHEMA';
  if (installed === undefined) return 'DOWNLOAD';
  return installed.version === manifest.version && installed.sha256 === manifest.sha256
    ? 'KEEP'
    : 'DOWNLOAD';
}

export function isStale(builtAt: string, now: Date, maxAgeDays = BUNDLE_MAX_AGE_DAYS): boolean {
  const t = Date.parse(builtAt);
  return Number.isNaN(t) || now.getTime() - t > maxAgeDays * 86_400_000;
}

export function installedFrom(m: BundleManifest): InstalledBundle {
  return {
    version: m.version,
    sha256: m.sha256,
    trials: m.trials,
    namedQuery: m.namedQuery,
    builtAt: m.builtAt,
  };
}

/** Narrows the stored record of the installed bundle (local storage is untrusted too). */
export function parseInstalled(json: unknown): InstalledBundle | undefined {
  if (typeof json !== 'object' || json === null) return undefined;
  const m = json as Record<string, unknown>;
  if (!isInt(m.version, 1) || !isInt(m.trials, 0)) return undefined;
  if (typeof m.sha256 !== 'string' || !SHA.test(m.sha256)) return undefined;
  if (typeof m.namedQuery !== 'string' || !NAME.test(m.namedQuery)) return undefined;
  if (typeof m.builtAt !== 'string') return undefined;
  return {
    version: m.version,
    sha256: m.sha256,
    trials: m.trials,
    namedQuery: m.namedQuery,
    builtAt: m.builtAt,
  };
}
