// Puts trials held in review by gate failures back into the compile queue, so a newer compiler
// version gets a chance (friction 45). Audit-sample reviews and reviewer decisions are left alone;
// the published version of a trial stays live until the recompile passes the gates.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/eval exec tsx \
//     scripts/requeue-review.ts [--apply]
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { DEFAULT_COMPILER_VERSION } from '@inclusion/trials';

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.PROJECT ?? 'inclusion-2fd28',
});
const db = getFirestore();
const apply = process.argv.includes('--apply');

const open = await db
  .collection('reviewQueue')
  .where('status', '==', 'OPEN')
  .where('reason', '==', 'GATES')
  .get();
const targets = [];
for (const d of open.docs) {
  const r = d.data();
  if (r.compilerVersion === DEFAULT_COMPILER_VERSION) continue; // already had the newest prompt
  const reg = (await db.collection('registry').doc(d.id).get()).data();
  if (reg?.scopeStatus !== 'IN_SCOPE' || reg.sourceHash !== r.sourceHash) continue;
  targets.push({ nctId: d.id, sourceHash: r.sourceHash as string });
}
console.log(
  `open gate reviews: ${open.size}, to requeue for ${DEFAULT_COMPILER_VERSION}: ${targets.length}`,
);
if (apply) {
  const writer = db.bulkWriter();
  for (const t of targets)
    void writer.set(db.collection('compileQueue').doc(t.nctId), {
      nctId: t.nctId,
      reason: 'RECOMPILE',
      sourceHash: t.sourceHash,
      attempts: 0,
      enqueuedAt: FieldValue.serverTimestamp(),
      leasedBy: null,
      leaseUntil: null,
    });
  await writer.close();
  console.log('requeued');
}
process.exit(0);
