// Operator run of revalidateCandidates (the admin callable): re-runs the gates on every candidate
// with the code in this checkout, after a gate change. Same code path as the Cloud Function.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/functions exec tsx scripts/revalidate.ts
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { serverConfig } from '../src/config.ts';
import { readCandidate, validateOne } from '../src/validate/firestore.ts';

const app = initializeApp({
  credential: applicationDefault(),
  projectId: process.env.PROJECT ?? 'inclusion-2fd28',
});
const db = getFirestore(app);
const counts: Record<string, number> = { PUBLISH: 0, REVIEW: 0, STALE: 0, invalid: 0 };
// The deployed thresholds (double_compile_threshold, review_sample_rate), or the defaults.
const settings = await serverConfig();
for (const doc of (await db.collection('candidates').get()).docs) {
  const c = readCandidate(doc.id, doc.data());
  if (c === undefined) {
    counts.invalid = (counts.invalid ?? 0) + 1;
    continue;
  }
  const d = await validateOne(db, c, settings);
  counts[d.kind] = (counts[d.kind] ?? 0) + 1;
}
console.log(counts);
process.exit(0);
