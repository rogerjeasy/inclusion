// Firestore adapter for ingestion: `registry/{nctId}`, `compileQueue/{nctId}`, `ingestRuns/{runId}`
// (architecture §8.3). The Admin SDK bypasses security rules; only these functions write here.
import type { Firestore } from 'firebase-admin/firestore';
import type { IngestPlan, PreviousEntry, ScopeStatus } from './plan.js';
import type { IngestReport, RegistryStore } from './run.js';

export const REGISTRY = 'registry';
export const COMPILE_QUEUE = 'compileQueue';
export const INGEST_RUNS = 'ingestRuns';

function isScopeStatus(v: unknown): v is ScopeStatus {
  return v === 'IN_SCOPE' || v === 'WITHDRAWN';
}

export function firestoreRegistryStore(db: Firestore): RegistryStore {
  return {
    async loadIndex() {
      const snap = await db
        .collection(REGISTRY)
        .select('sourceHash', 'recordHash', 'scopeStatus')
        .get();
      const index = new Map<string, PreviousEntry>();
      for (const d of snap.docs) {
        const { sourceHash, recordHash, scopeStatus } = d.data();
        if (
          typeof sourceHash !== 'string' ||
          typeof recordHash !== 'string' ||
          !isScopeStatus(scopeStatus)
        ) {
          continue; // a malformed document is re-ingested as new
        }
        index.set(d.id, { sourceHash, recordHash, scopeStatus });
      }
      return index;
    },

    async apply(plan: IngestPlan, at: Date) {
      const writer = db.bulkWriter();
      for (const s of plan.upserts) {
        writer.set(db.collection(REGISTRY).doc(s.study.nctId), {
          nctId: s.study.nctId,
          scopeStatus: 'IN_SCOPE',
          cancers: s.cancers,
          sourceHash: s.sourceHash,
          recordHash: s.recordHash,
          fetchedAt: at,
          study: s.study,
        });
      }
      // A new or amended trial replaces any queue item and its lease: a compile of the old text
      // still in flight is discarded by validateCompiled, which checks the sourceHash.
      for (const q of plan.enqueue) {
        writer.set(db.collection(COMPILE_QUEUE).doc(q.nctId), {
          nctId: q.nctId,
          reason: q.reason,
          sourceHash: q.sourceHash,
          attempts: 0,
          enqueuedAt: at,
          leasedBy: null,
          leaseUntil: null,
        });
      }
      // Withdrawn trials keep their registry document (the next bundle drops them) and any queue
      // item; the console skips queue items whose trial is no longer in scope.
      for (const id of plan.withdraw) {
        writer.update(db.collection(REGISTRY).doc(id), {
          scopeStatus: 'WITHDRAWN',
          withdrawnAt: at,
        });
      }
      await writer.close();
    },

    async recordRun(report: IngestReport) {
      await db.collection(INGEST_RUNS).doc(report.runId).set(report);
    },
  };
}
