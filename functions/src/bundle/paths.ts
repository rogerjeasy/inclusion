// Bundle naming and the public paths serveBundle answers (architecture §7.1, ADR-03, PRV-06).
// Everyone in scope downloads the same two files: the manifest, then the bundle it names.
import { canonicalJson, type Site } from '@inclusion/trials';

export const SCOPE = 'oncology-us';
export const BUNDLE_TOPIC = `bundle-${SCOPE}`;
/** The named query clients run against the loaded bundle (`namedQuery(db, ...)`). */
export const NAMED_QUERY = `${SCOPE}-trials`;
export const MANIFEST_FILE = `${SCOPE}.json`;
/** Daily Pulse: the published triage-program-1 the apps read from the bundle (web: TRIAGE_QUERY). */
export const TRIAGE_QUERY = `${SCOPE}-triage`;

export const bundleId = (version: number) => `${SCOPE}-v${version}`;
export const bundleFile = (version: number) => `${bundleId(version)}.bundle`;

export interface ServedObject {
  readonly object: string;
  readonly contentType: string;
  readonly cacheControl: string;
  readonly gzip: boolean;
  /** Open data (OpenCriteria): any site may fetch it from a browser. */
  readonly cors?: true;
}

const BUNDLE_PATH = new RegExp(`^/bundles/(${SCOPE}-v[1-9][0-9]{0,6}\\.bundle)$`);
/** Answers prepared in advance for the synthetic demo patients (public: synthetic data only). */
const DEMO_PACK_PATH = new RegExp(`^/bundles/(${SCOPE}-v[1-9][0-9]{0,6}\\.demo\\.json)$`);
export const demoPackFile = (version: number) => `${bundleId(version)}.demo.json`;
const MANIFEST_PATH = `/bundles/${MANIFEST_FILE}`;
/** The public site's showcase: real trials checked for a synthetic patient (public data only). */
export const SHOWCASE_FILE = `${SCOPE}.showcase.json`;
const SHOWCASE_PATH = `/bundles/${SHOWCASE_FILE}`;

/** OpenCriteria (ECO-01): the latest pointer and the versioned, immutable datasets. */
const OPEN_LATEST_PATH = '/open/latest.json';
const OPEN_DATASET_PATH = /^\/(open\/opencriteria-v[1-9][0-9]{0,6}\.json)$/;

/** Maps a request path to the object to serve, or undefined (404) for anything else. */
export function resolveServePath(path: string): ServedObject | undefined {
  if (path === OPEN_LATEST_PATH) {
    return {
      object: 'open/latest.json',
      contentType: 'application/json',
      cacheControl: 'public, max-age=300',
      gzip: false,
      cors: true,
    };
  }
  const open = path.match(OPEN_DATASET_PATH);
  if (open?.[1] !== undefined) {
    return {
      object: open[1],
      contentType: 'application/json',
      cacheControl: 'public, max-age=31536000, immutable',
      gzip: false,
      cors: true,
    };
  }
  if (path === MANIFEST_PATH) {
    // Short cache: a new bundle reaches clients within minutes of a build.
    return {
      object: MANIFEST_FILE,
      contentType: 'application/json',
      cacheControl: 'public, max-age=300',
      gzip: false,
    };
  }
  if (path === SHOWCASE_PATH) {
    // Rebuilt after each bundle; the public site may show it an hour late.
    return {
      object: SHOWCASE_FILE,
      contentType: 'application/json',
      cacheControl: 'public, max-age=3600',
      gzip: false,
    };
  }
  const demo = path.match(DEMO_PACK_PATH);
  if (demo?.[1] !== undefined) {
    // Rebuilt with each bundle under the same version, so it may change: a short cache.
    return {
      object: demo[1],
      contentType: 'application/json',
      cacheControl: 'public, max-age=3600',
      gzip: false,
    };
  }
  const m = path.match(BUNDLE_PATH);
  if (m?.[1] === undefined) return undefined;
  // Versioned file names never change content, so the CDN may keep them forever.
  return {
    object: m[1],
    contentType: 'application/octet-stream',
    cacheControl: 'public, max-age=31536000, immutable',
    gzip: true,
  };
}

/** The manifest clients fetch to find, and verify, the current bundle. */
export interface BundleManifest {
  readonly scope: string;
  readonly version: number;
  readonly path: string;
  /** SHA-256 of the uncompressed bundle, as the client holds it after download. */
  readonly sha256: string;
  readonly bytes: number;
  readonly gzipBytes: number;
  readonly trials: number;
  readonly schemaVersion: string;
  readonly namedQuery: string;
  readonly builtAt: string;
  /** TRI-11: the signing key (`kms-p256-v{N}`) and the base64 DER signature of the manifest message. */
  readonly keyId?: string;
  readonly signature?: string;
}

export function nextVersion(versions: readonly number[]): number {
  return versions.reduce((m, v) => (Number.isInteger(v) && v > m ? v : m), 0) + 1;
}

export function sitesEqual(a: readonly Site[], b: readonly Site[]): boolean {
  return canonicalJson(a) === canonicalJson(b);
}
