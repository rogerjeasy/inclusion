// Validation gates (TRI-02): runs on every candidate the console writes, and on demand for all
// candidates (after a gate change, or for candidates written before this function existed).
// Deterministic; no AI (ADR-01).
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin.js';
import { serverConfig } from './config.js';
import { readCandidate, validateOne } from './validate/firestore.js';

export const validateCompiled = onDocumentWritten(
  { document: 'candidates/{id}', memory: '512MiB', retry: false },
  async (event) => {
    const id = event.params.id;
    const c = readCandidate(id, event.data?.after.data());
    if (c === undefined) return;
    const d = await validateOne(db(), c, await serverConfig());
    logger.info('gates', {
      nctId: id,
      decision: d.kind,
      ...(d.kind !== 'STALE' && d.doubleCompile ? { agreement: d.doubleCompile.agreement } : {}),
      ...(d.kind === 'STALE' ? { reason: d.reason } : {}),
      ...(d.kind === 'REVIEW' ? { failures: d.failures.map((f) => `${f.gate}:${f.code}`) } : {}),
      ...(d.kind === 'PUBLISH' ? { audit: d.audit } : {}),
    });
  },
);

export const revalidateCandidates = onCall(
  { enforceAppCheck: true, timeoutSeconds: 1800, memory: '1GiB', maxInstances: 1 },
  async (req) => {
    if (req.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'Admins only.');
    const counts = { PUBLISH: 0, REVIEW: 0, STALE: 0, invalid: 0 };
    const settings = await serverConfig();
    const snap = await db().collection('candidates').get();
    for (const doc of snap.docs) {
      const c = readCandidate(doc.id, doc.data());
      if (c === undefined) {
        counts.invalid++;
        continue;
      }
      counts[(await validateOne(db(), c, settings)).kind]++;
    }
    logger.info('revalidate_complete', counts);
    return counts;
  },
);
