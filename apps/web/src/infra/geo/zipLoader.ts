// Loads the offline ZIP → centroid table (gap G9) as its own chunk, on first use. The ZIP code is
// looked up on the device and never sent anywhere.
import type { ZipLookupPort } from '../../application';
import { createZipIndex } from '../../records/geo';

let index: Promise<ZipLookupPort> | null = null;

export function loadZipLookup(): Promise<ZipLookupPort> {
  index ??= import('../../records/geo/zipCentroids.data').then((m) =>
    createZipIndex(m.ZIP_CENTROIDS),
  );
  return index;
}
