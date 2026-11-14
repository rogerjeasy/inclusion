// Firestore adapters for the compile loop: `compileQueue` (leases), `registry` (read only) and
// `candidates` (architecture §8.3). Security rules restrict each write to these exact shapes.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type { RegistryStudy } from '@inclusion/trials';
import type {
  Candidate,
  LeasedItem,
  QueuePort,
  RegistryEntry,
  RegistryPort,
} from '../compile/worker';

export const LEASE_MS = 5 * 60_000;
export const MAX_ATTEMPTS = 3;
/** A parked item (too many failures) waits this long, then shows up again. */
export const PARK_MS = 7 * 24 * 60 * 60_000;
/** How many queue items to look at per lease; unleased items (leaseUntil null) sort first. */
const SCAN = 20;

/** Backoff after a failed attempt: 2, 4, then park. */
export function releaseDelayMs(attempts: number): number {
  return attempts >= MAX_ATTEMPTS ? PARK_MS : 2 ** attempts * 60_000;
}

function isFree(data: Record<string, unknown>, now: number): boolean {
  const until = data.leaseUntil;
  return until === null || (until instanceof Timestamp && until.toMillis() <= now);
}

export function firestoreQueue(
  db: Firestore,
  uid: string,
  now: () => number = Date.now,
): QueuePort {
  const queue = collection(db, 'compileQueue');
  return {
    async lease(): Promise<LeasedItem | undefined> {
      const snap = await getDocs(query(queue, orderBy('leaseUntil'), limit(SCAN)));
      for (const d of snap.docs) {
        if (!isFree(d.data(), now())) continue;
        const leased = await runTransaction(db, async (tx) => {
          const fresh = await tx.get(d.ref);
          const data = fresh.data();
          if (data === undefined || !isFree(data, now())) return undefined;
          const attempts = (typeof data.attempts === 'number' ? data.attempts : 0) + 1;
          tx.update(d.ref, {
            leasedBy: uid,
            leaseUntil: Timestamp.fromMillis(now() + LEASE_MS),
            attempts,
            lastAttemptAt: serverTimestamp(),
          });
          return { nctId: d.id, attempts };
        });
        if (leased !== undefined) return leased;
      }
      return undefined;
    },

    async complete(c: Candidate) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'candidates', c.nctId), {
        ...c,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch.delete(doc(queue, c.nctId));
      await batch.commit();
    },

    async drop(nctId: string) {
      await deleteDoc(doc(queue, nctId));
    },

    async release(item: LeasedItem, code: string) {
      await runTransaction(db, async (tx) => {
        const ref = doc(queue, item.nctId);
        const fresh = await tx.get(ref);
        // Ingestion may have replaced the item (the trial changed) while it was leased.
        if (!fresh.exists() || fresh.data().leasedBy !== uid) return;
        tx.update(ref, {
          leasedBy: uid,
          leaseUntil: Timestamp.fromMillis(now() + releaseDelayMs(item.attempts)),
          lastError: code,
        });
      });
    },
  };
}

export function firestoreRegistry(db: Firestore): RegistryPort {
  return {
    async get(nctId: string): Promise<RegistryEntry | undefined> {
      const snap = await getDoc(doc(db, 'registry', nctId));
      const d = snap.data();
      if (d === undefined || typeof d.sourceHash !== 'string') return undefined;
      if (d.scopeStatus !== 'IN_SCOPE' && d.scopeStatus !== 'WITHDRAWN') return undefined;
      return {
        study: d.study as RegistryStudy,
        sourceHash: d.sourceHash,
        scopeStatus: d.scopeStatus,
      };
    },
  };
}
