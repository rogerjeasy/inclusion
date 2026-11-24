// The public site's showcase, rebuilt with every bundle (and again when the demo pack is
// published): the synthetic demo patients screened against the new trial list with the web app's
// own engine, bundled in by esbuild. Public data only; nothing about a real person. No model is
// called: the demo pack's prepared answers are used when they exist for this bundle or one of the
// few before it (answers are keyed by question text).
import {
  demoPackVersions,
  parseDemoPack,
} from '../../../apps/web/src/application/patient/demoPack';
import { showcaseFromSamples } from '../../../apps/web/src/application/showcase/fromSamples';
import type { CriteriaProgram } from '../../../apps/web/src/domain';
import { demoPackFile, SHOWCASE_FILE, type BundleManifest } from './paths.js';

/** The Storage calls the showcase needs (firebase-admin's Bucket satisfies it). */
export interface ShowcaseBucket {
  file(name: string): {
    exists(): Promise<[boolean]>;
    download(): Promise<[Buffer]>;
    save(
      data: string,
      options: { contentType: string; metadata?: Record<string, unknown>; resumable?: boolean },
    ): Promise<unknown>;
  };
}

/** PUBLISHED, or SKIPPED when no synthetic patient has trials worth showing. */
export type ShowcaseOutcome = 'PUBLISHED' | 'SKIPPED';

async function readOnePack(bucket: ShowcaseBucket, version: number) {
  const file = bucket.file(demoPackFile(version));
  const [exists] = await file.exists();
  if (!exists) return null;
  const [bytes] = await file.download();
  try {
    return parseDemoPack(JSON.parse(bytes.toString('utf8')));
  } catch {
    return null;
  }
}

/** The pack a demo of this list would use: its own, or the newest of the few lists before it. */
async function readDemoPack(bucket: ShowcaseBucket, version: number) {
  for (const v of demoPackVersions(version)) {
    const pack = await readOnePack(bucket, v);
    if (pack !== null) return pack;
  }
  return null;
}

export async function publishShowcase(
  bucket: ShowcaseBucket,
  manifest: Pick<BundleManifest, 'version' | 'trials' | 'gzipBytes' | 'builtAt'>,
  programs: readonly CriteriaProgram[],
  now: Date,
): Promise<ShowcaseOutcome> {
  const pack = await readDemoPack(bucket, manifest.version);
  const { showcase } = showcaseFromSamples(manifest, programs, pack, now);
  if (showcase === null) return 'SKIPPED';
  await bucket.file(SHOWCASE_FILE).save(JSON.stringify(showcase), {
    contentType: 'application/json',
    metadata: { cacheControl: 'public, max-age=3600' },
    resumable: false,
  });
  return 'PUBLISHED';
}
