// Firestore and callable adapters for the drift monitor (OPS-07). The console reads today's probes
// and the reports (staff rules), writes one recompile per probe (admin rules check the probe), and
// asks driftSampleNow to pick today's sample.
import type { FirebaseApp } from 'firebase/app';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { fetchAndActivate, getRemoteConfig, getValue } from 'firebase/remote-config';
import type { DriftProbe, DriftQueuePort } from '../compile/drift';
import { driftReportFrom, type DriftReport } from '../drift/report';

const today = (now: Date) => now.toISOString().slice(0, 10);

export function firestoreDriftQueue(
  db: Firestore,
  uid: string,
  now: () => Date = () => new Date(),
): DriftQueuePort {
  return {
    async probes(): Promise<DriftProbe[]> {
      const snap = await getDocs(collection(db, 'driftProbes'));
      return snap.docs.flatMap((d) => {
        const p = d.data();
        return p.day === today(now()) &&
          typeof p.sourceHash === 'string' &&
          typeof p.compilerVersion === 'string'
          ? [
              {
                nctId: d.id,
                day: p.day,
                sourceHash: p.sourceHash,
                compilerVersion: p.compilerVersion,
              },
            ]
          : [];
      });
    },
    async complete(c) {
      await setDoc(doc(db, 'driftCandidates', c.nctId), {
        nctId: c.nctId,
        day: c.day,
        sourceHash: c.sourceHash,
        compilerVersion: c.compilerVersion,
        model: c.model,
        program: c.program,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    },
  };
}

export async function loadDriftReports(db: Firestore): Promise<DriftReport[]> {
  const snap = await getDocs(
    query(collection(db, 'driftReports'), orderBy('day', 'desc'), limit(14)),
  );
  return snap.docs.flatMap((d) => {
    const r = driftReportFrom(d.data());
    return r === undefined ? [] : [r];
  });
}

export async function driftSampleNow(app: FirebaseApp): Promise<{ sampled: number }> {
  const call = httpsCallable<void, { sampled: number }>(getFunctions(app), 'driftSampleNow', {
    timeout: 120_000,
  });
  return (await call()).data;
}

/** Remote Config drift_monitor_enabled (default off). */
export async function driftEnabled(app: FirebaseApp): Promise<boolean> {
  const rc = getRemoteConfig(app);
  rc.defaultConfig = { ...rc.defaultConfig, drift_monitor_enabled: false };
  try {
    await fetchAndActivate(rc);
  } catch {
    // Offline or blocked: the default (off) applies.
  }
  return getValue(rc, 'drift_monitor_enabled').asBoolean();
}
