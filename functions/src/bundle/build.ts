// buildBundle (architecture §7.1): refresh published trials' sites from the registry, drop
// withdrawn trials, build one Firestore bundle for the scope, upload it gzip-encoded with its
// SHA-256, point the manifest at it, rebuild the public site's showcase from the same trials, and
// ping the FCM topic with the version only.
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip as gzipCb } from 'node:zlib';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import type { Site } from '@inclusion/trials';
import type { CriteriaProgram } from '../../../apps/web/src/domain';
import {
  BUNDLE_TOPIC,
  bundleFile,
  bundleId,
  MANIFEST_FILE,
  NAMED_QUERY,
  nextVersion,
  SCOPE,
  sitesEqual,
  type BundleManifest,
} from './paths.js';
import { publishShowcase, type ShowcaseOutcome } from './showcase.js';
import publishedKeys from '../../../packages/conformance/signing/keys.json' with { type: 'json' };
import {
  checkSignature,
  signManifest,
  SigningError,
  type ManifestSigner,
  type PublishedKey,
  type SignatureCheck,
} from './sign.js';

const gzip = promisify(gzipCb);

/** The few Storage calls buildBundle needs (firebase-admin's Bucket satisfies it). */
export interface BundleBucket {
  file(name: string): {
    exists(): Promise<[boolean]>;
    download(): Promise<[Buffer]>;
    save(
      data: Buffer | string,
      options: { contentType: string; metadata?: Record<string, unknown>; resumable?: boolean },
    ): Promise<unknown>;
  };
}

export interface BuildReport {
  readonly version: number;
  readonly trials: number;
  readonly sitesRefreshed: number;
  readonly withdrawn: number;
  readonly invalid: number;
  readonly bytes: number;
  readonly gzipBytes: number;
  readonly sha256: string;
  /** The public site's showcase: rebuilt, skipped (nothing to show) or failed (the bundle stands). */
  readonly showcase: ShowcaseOutcome | 'FAILED';
  /** TRI-11: the manifest's signature against the keys the apps embed, or UNSIGNED (tests only). */
  readonly signature: Exclude<SignatureCheck, 'MISMATCH'> | 'UNSIGNED';
}

/** The keys the apps embed (packages/conformance/signing/keys.json), bundled at build time. */
const APP_KEYS = (publishedKeys as { keys: PublishedKey[] }).keys;

const PUBLISHED = 'PUBLISHED';

async function lastVersions(db: Firestore): Promise<number[]> {
  const snap = await db.collection('bundles').where('scope', '==', SCOPE).select('version').get();
  return snap.docs.map((d) => Number(d.get('version')));
}

export async function buildBundleOnce(
  db: Firestore,
  bucket: BundleBucket,
  messaging: Messaging | undefined,
  now: Date,
  /** Cloud KMS in production (always passed by the function). Undefined only in tests. */
  signer?: ManifestSigner,
  appKeys: readonly PublishedKey[] = APP_KEYS,
): Promise<BuildReport> {
  const trials = db.collection('trials');

  // 1. Refresh sites and drop trials that left the scope (G13: no recompilation needed).
  const published = await trials.where('status', '==', PUBLISHED).get();
  const regRefs = published.docs.map((d) => db.collection('registry').doc(d.id));
  const registry =
    regRefs.length === 0
      ? []
      : await db.getAll(...regRefs, { fieldMask: ['scopeStatus', 'study.sites'] });
  const regById = new Map(registry.map((r) => [r.id, r]));
  let sitesRefreshed = 0;
  let withdrawn = 0;
  let invalid = 0;
  const writer = db.bulkWriter();
  for (const t of published.docs) {
    const reg = regById.get(t.id);
    if (reg === undefined || !reg.exists || reg.get('scopeStatus') !== 'IN_SCOPE') {
      withdrawn++;
      writer.update(t.ref, { status: 'WITHDRAWN', withdrawnAt: FieldValue.serverTimestamp() });
      continue;
    }
    // Defense in depth: rules already stop clients writing `trials`, but a program that does not
    // validate never ships, whoever wrote it.
    if (!validateCriteriaProgram(t.get('program')).ok) {
      invalid++;
      writer.update(t.ref, { status: 'INVALID', invalidAt: FieldValue.serverTimestamp() });
      continue;
    }
    const sites = (reg.get('study.sites') ?? []) as Site[];
    if (!sitesEqual(sites, (t.get('program.sites') ?? []) as Site[])) {
      sitesRefreshed++;
      writer.update(t.ref, {
        'program.sites': sites,
        sitesRefreshedAt: FieldValue.serverTimestamp(),
      });
    }
  }
  await writer.close();

  // 2. The next version and its in-bundle manifest document.
  const version = nextVersion(await lastVersions(db));
  const id = bundleId(version);
  const included = await trials.where('status', '==', PUBLISHED).get();
  const manifestRef = db.collection('bundles').doc(id);
  await manifestRef.set({
    scope: SCOPE,
    version,
    status: 'BUILDING',
    schemaVersion: 'facts-onc-1',
    namedQuery: NAMED_QUERY,
    trials: included.size,
    builtAt: now,
  });

  // 3. Build: the trials (as a named query the apps run offline) plus the manifest document.
  const builder = db.bundle(id);
  builder.add(NAMED_QUERY, included);
  builder.add(await manifestRef.get());
  const raw = builder.build();
  const sha256 = createHash('sha256').update(raw).digest('hex');
  const zipped = await gzip(raw, { level: 9 });

  // 4. Upload the immutable bundle, then repoint the manifest (the order matters: a client that
  //    reads the new manifest can always fetch the file it names).
  await bucket.file(bundleFile(version)).save(zipped, {
    contentType: 'application/octet-stream',
    metadata: { contentEncoding: 'gzip', cacheControl: 'public, max-age=31536000, immutable' },
    resumable: false,
  });
  const unsigned: BundleManifest = {
    scope: SCOPE,
    version,
    path: `/bundles/${bundleFile(version)}`,
    sha256,
    bytes: raw.length,
    gzipBytes: zipped.length,
    trials: included.size,
    schemaVersion: 'facts-onc-1',
    namedQuery: NAMED_QUERY,
    builtAt: now.toISOString(),
  };
  // TRI-11: sign before repointing. A signing failure throws, and the previous manifest (and
  // bundle) stays live: an unsigned manifest is never published by the deployed function.
  let manifest: BundleManifest = unsigned;
  let signature: BuildReport['signature'] = 'UNSIGNED';
  if (signer !== undefined) {
    const signed = await signManifest(unsigned, signer);
    const check = checkSignature(signed, appKeys);
    if (check === 'MISMATCH') throw new SigningError('KMS_INTEGRITY');
    manifest = signed;
    signature = check;
  }
  await bucket.file(MANIFEST_FILE).save(JSON.stringify(manifest), {
    contentType: 'application/json',
    metadata: { cacheControl: 'public, max-age=300' },
    resumable: false,
  });
  await manifestRef.update({
    status: 'PUBLISHED',
    sha256,
    bytes: raw.length,
    gzipBytes: zipped.length,
    sitesRefreshed,
    withdrawn,
    invalid,
    ...(manifest.keyId === undefined ? {} : { keyId: manifest.keyId }),
  });

  // 5. The public site's showcase, from the trials just published. Best effort: the bundle is
  //    already live, so a failure here is reported, never thrown.
  let showcase: BuildReport['showcase'];
  try {
    const programs = included.docs.map((d) => d.get('program') as CriteriaProgram);
    showcase = await publishShowcase(bucket, manifest, programs, now);
  } catch {
    showcase = 'FAILED';
  }

  // 6. Content-free ping: the version number only, to everyone subscribed to the scope.
  if (messaging !== undefined) {
    await messaging
      .send({ topic: BUNDLE_TOPIC, data: { v: String(version) } })
      .catch(() => undefined);
  }

  return {
    version,
    trials: included.size,
    sitesRefreshed,
    withdrawn,
    invalid,
    bytes: raw.length,
    gzipBytes: zipped.length,
    sha256,
    showcase,
    signature,
  };
}
