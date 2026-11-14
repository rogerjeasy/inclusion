// Pipeline counts for the console dashboard, and the admin-triggered ingestion run.
import type { FirebaseApp } from 'firebase/app';
import {
  collection,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';

export interface PipelineStats {
  readonly queued: number;
  readonly candidates: number;
  readonly reviewQueue: number;
  readonly trials: number;
  readonly lastIngest?: {
    readonly runId: string;
    readonly complete: boolean;
    readonly seen: number;
    readonly enqueued: number;
  };
}

async function count(db: Firestore, name: string): Promise<number> {
  return (await getCountFromServer(collection(db, name))).data().count;
}

export async function loadStats(db: Firestore): Promise<PipelineStats> {
  const [queued, candidates, reviewQueue, trials, runs] = await Promise.all([
    count(db, 'compileQueue'),
    count(db, 'candidates'),
    count(db, 'reviewQueue'),
    count(db, 'trials'),
    getDocs(query(collection(db, 'ingestRuns'), orderBy('startedAt', 'desc'), limit(1))),
  ]);
  const run = runs.docs[0]?.data();
  return {
    queued,
    candidates,
    reviewQueue,
    trials,
    ...(run === undefined
      ? {}
      : {
          lastIngest: {
            runId: String(run.runId),
            complete: run.complete === true,
            seen: Number(run.counts?.seen ?? 0),
            enqueued: Number(run.enqueued ?? 0),
          },
        }),
  };
}

export async function runIngestNow(
  app: FirebaseApp,
): Promise<{ enqueued: number; complete: boolean }> {
  const call = httpsCallable<void, { enqueued: number; complete: boolean }>(
    getFunctions(app),
    'runIngestNow',
    { timeout: 1_800_000 },
  );
  return (await call()).data;
}
