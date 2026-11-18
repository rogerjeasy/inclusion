// Publishes the OpenCriteria dataset for one bundle version: the immutable versioned file first,
// then the `latest` pointer (a reader of the pointer can always fetch the file it names).
import { createHash } from 'node:crypto';
import type { CriteriaProgram1 } from '@inclusion/trials';
import {
  OPEN_LATEST_FILE,
  OPEN_LICENSE,
  openDataset,
  openDatasetFile,
  type OpenLatest,
} from './dataset.js';

/** The Storage calls publishing needs (firebase-admin's Bucket satisfies it). */
export interface OpenBucket {
  file(name: string): {
    save(
      data: string,
      options: { contentType: string; metadata?: Record<string, unknown>; resumable?: boolean },
    ): Promise<unknown>;
  };
}

export async function publishOpenCriteria(
  bucket: OpenBucket,
  version: number,
  scope: string,
  programs: readonly CriteriaProgram1[],
  now: Date,
): Promise<OpenLatest> {
  const data = JSON.stringify(openDataset(version, scope, programs, now));
  const latest: OpenLatest = {
    dataset: 'OpenCriteria',
    version,
    path: `/${openDatasetFile(version)}`,
    sha256: createHash('sha256').update(data).digest('hex'),
    bytes: Buffer.byteLength(data),
    count: programs.length,
    generatedAt: now.toISOString(),
    license: OPEN_LICENSE.id,
  };
  await bucket.file(openDatasetFile(version)).save(data, {
    contentType: 'application/json',
    metadata: { cacheControl: 'public, max-age=31536000, immutable' },
    resumable: false,
  });
  await bucket.file(OPEN_LATEST_FILE).save(JSON.stringify(latest), {
    contentType: 'application/json',
    metadata: { cacheControl: 'public, max-age=300' },
    resumable: false,
  });
  return latest;
}
