// buildBundle (architecture §7.1): refresh published trials' sites and registry dates, drop
// withdrawn trials, compute each trial's amendment (TRI-06) and family (TRI-08), build one
// Firestore bundle for the scope, upload it gzip-encoded with its SHA-256, sign the manifest
// (TRI-11) and point it at the bundle, then publish the showcase and the OpenCriteria dataset
// (ECO-01) from the same trials, and ping the FCM topic with the version only. No AI (ADR-01).
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip as gzipCb } from 'node:zlib';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Messaging, TopicMessage } from 'firebase-admin/messaging';
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import {
  canonicalJson,
  type CriteriaProgram1,
  type RegistryIntervention,
  type Site,
} from '@inclusion/trials';
import type { CriteriaProgram } from '../../../apps/web/src/domain';
import { publishOpenCriteria } from '../open/publish.js';
import { amendment, PUBLISHED_PROGRAMS, readSnapshot, snapshotOf } from './amend.js';
import { groupFamilies } from './families.js';
import {
  BUNDLE_TOPIC,
  bundleFile,
  bundleId,
  MANIFEST_FILE,
  NAMED_QUERY,
  TRIAGE_QUERY,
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
  /** TRI-07: programs whose registry "last updated" date moved since the last build. */
  readonly datesRefreshed: number;
  /** TRI-06: trials whose rules or recruiting sites changed since the version last shipped. */
  readonly amended: number;
  /** TRI-08: families of two or more near-duplicate trials, and how many trials they hold. */
  readonly families: number;
  readonly familyMembers: number;
  /** ECO-01: the open dataset, published or failed (the bundle stands either way). */
  readonly openCriteria: 'PUBLISHED' | 'FAILED';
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
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const same = (a: unknown, b: unknown) => canonicalJson(a ?? null) === canonicalJson(b ?? null);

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
  const snapshots = db.collection(PUBLISHED_PROGRAMS);
  const version = nextVersion(await lastVersions(db));

  // 1. Refresh sites and registry dates, and drop trials that left the scope (G13: no
  //    recompilation needed for either).
  const published = await trials.where('status', '==', PUBLISHED).get();
  const ids = published.docs.map((d) => d.id);
  const [registry, previous] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
          db.getAll(...ids.map((i) => db.collection('registry').doc(i)), {
            fieldMask: ['scopeStatus', 'study.sites', 'study.lastUpdated', 'study.interventions'],
          }),
          db.getAll(...ids.map((i) => snapshots.doc(i))),
        ]);
  const regById = new Map(registry.map((r) => [r.id, r]));
  const prevById = new Map(previous.map((p) => [p.id, p]));
  let sitesRefreshed = 0;
  let datesRefreshed = 0;
  let withdrawn = 0;
  let invalid = 0;
  const shipping: {
    ref: FirebaseFirestore.DocumentReference;
    program: CriteriaProgram1;
    interventions: readonly RegistryIntervention[];
    update: Record<string, unknown>;
  }[] = [];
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
    const stored = t.get('program') as CriteriaProgram1;
    const update: Record<string, unknown> = {};
    const sites = (reg.get('study.sites') ?? []) as Site[];
    if (!sitesEqual(sites, stored.sites ?? [])) {
      sitesRefreshed++;
      update['program.sites'] = sites;
      update.sitesRefreshedAt = FieldValue.serverTimestamp();
    }
    // TRI-07: the listing's "last updated" date moves with site and status edits too, which do not
    // trigger a recompile; the apps warn on stale listings from it.
    const lastUpdated = reg.get('study.lastUpdated');
    const freshDate =
      typeof lastUpdated === 'string' && DATE.test(lastUpdated) ? lastUpdated : undefined;
    if (freshDate !== undefined && freshDate !== stored.lastUpdated) {
      datesRefreshed++;
      update['program.lastUpdated'] = freshDate;
    }
    shipping.push({
      ref: t.ref,
      program: { ...stored, sites, ...(freshDate === undefined ? {} : { lastUpdated: freshDate }) },
      interventions: (reg.get('study.interventions') ?? []) as RegistryIntervention[],
      update,
    });
  }

  // 2. Amendment Watch (TRI-06) and trial families (TRI-08), deterministic, written onto the
  //    programs so the bundle carries them.
  const families = groupFamilies(
    shipping.map((s) => ({
      nctId: s.program.nctId,
      scope: s.program.scope,
      phase: s.program.phase,
      interventions: s.interventions,
    })),
  );
  let amended = 0;
  for (const s of shipping) {
    const prev = readSnapshot(prevById.get(s.ref.id)?.data());
    const a = amendment(prev, s.program);
    if (a.amended) amended++;
    if (!same(s.program.diff, a.diff)) s.update['program.diff'] = a.diff ?? FieldValue.delete();
    const family = families.get(s.ref.id);
    if (!same(s.program.family, family)) {
      s.update['program.family'] = family ?? FieldValue.delete();
    }
    if (Object.keys(s.update).length > 0) writer.update(s.ref, s.update);
  }
  await writer.close();

  // 3. The in-bundle manifest document.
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
  // Daily Pulse: the triage program that passed validateTriage (none yet: the apps keep the one
  // they ship with).
  builder.add(
    TRIAGE_QUERY,
    await db.collection('triagePrograms').where('status', '==', 'CURRENT').get(),
  );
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

  // 5. Remember what shipped, exactly as shipped, for the next build's amendments.
  const programs = included.docs.map((d) => d.get('program') as CriteriaProgram1);
  const snapshotWriter = db.bulkWriter();
  for (const p of programs) snapshotWriter.set(snapshots.doc(p.nctId), snapshotOf(p, version));
  await snapshotWriter.close();

  // 6. The public site's showcase and the OpenCriteria dataset, from the trials just published.
  //    Best effort: the bundle is already live, so a failure here is reported, never thrown.
  let showcase: BuildReport['showcase'];
  try {
    showcase = await publishShowcase(bucket, manifest, programs as CriteriaProgram[], now);
  } catch {
    showcase = 'FAILED';
  }
  let openCriteria: BuildReport['openCriteria'];
  try {
    await publishOpenCriteria(bucket, version, SCOPE, programs, now);
    openCriteria = 'PUBLISHED';
  } catch {
    openCriteria = 'FAILED';
  }

  // 7. Content-free ping: the version number only, to everyone subscribed to the scope. Devices
  //    re-screen locally against the new bundle (Amendment Watch); the server never learns who
  //    matched what.
  if (messaging !== undefined) {
    await messaging.send(bundlePing(version)).catch(() => undefined);
  }

  const familyIds = new Set([...families.values()].map((f) => f.id));
  return {
    version,
    trials: included.size,
    sitesRefreshed,
    datesRefreshed,
    amended,
    families: familyIds.size,
    familyMembers: families.size,
    openCriteria,
    withdrawn,
    invalid,
    bytes: raw.length,
    gzipBytes: zipped.length,
    sha256,
    showcase,
    signature,
  };
}

/**
 * The content-free bundle ping. Data-only on Android (normal priority, so it never wakes the screen);
 * on iOS a silent background push (`content-available`, priority 5, no alert) so the app can sync
 * and re-screen. Identical for every subscriber: the version number and nothing else.
 */
export function bundlePing(version: number): TopicMessage {
  return {
    topic: BUNDLE_TOPIC,
    data: { v: String(version) },
    android: { priority: 'normal' },
    apns: {
      headers: { 'apns-push-type': 'background', 'apns-priority': '5' },
      payload: { aps: { contentAvailable: true } },
    },
  };
}
