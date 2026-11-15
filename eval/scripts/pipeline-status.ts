// Operator view of the trial pipeline: queue, candidates, published trials and open reviews, with
// the gate failures that hold trials in review. Read-only.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/eval exec tsx \
//     scripts/pipeline-status.ts [compilerVersion]
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.PROJECT ?? 'inclusion-2fd28',
});
const db = getFirestore();
const version = process.argv[2];

const [queue, candidates, trials, reviews] = await Promise.all([
  db.collection('compileQueue').get(),
  db.collection('candidates').get(),
  db.collection('trials').get(),
  db.collection('reviewQueue').get(),
]);
const ofVersion = <T extends { compilerVersion?: unknown }>(d: T) =>
  version === undefined || d.compilerVersion === version;
const published = trials.docs
  .map((d) => d.data())
  .filter((d) => d.status === 'PUBLISHED' && ofVersion(d));
const open = reviews.docs.map((d) => d.data()).filter((d) => d.status === 'OPEN' && ofVersion(d));
const failures: Record<string, number> = {};
for (const r of open)
  for (const f of (r.failures ?? []) as { gate: string; code: string }[])
    failures[`${f.gate}:${f.code}`] = (failures[`${f.gate}:${f.code}`] ?? 0) + 1;
const reasons: Record<string, number> = {};
for (const r of open) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
console.log({
  version: version ?? 'all',
  compileQueue: queue.size,
  candidates: candidates.docs.filter((d) => ofVersion(d.data())).length,
  published: published.length,
  openReviews: open.length,
  reviewReasons: reasons,
  gateFailures: failures,
});
process.exit(0);
