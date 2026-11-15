// Pure ingestion planning: given what Firestore holds and what the registry returned, decide what
// to write, what to (re)compile and what has left the scope (architecture §7.1). No I/O.
import type { Cancer, OutOfScopeReason, RegistryStudy } from '@inclusion/trials';

export type ScopeStatus = 'IN_SCOPE' | 'WITHDRAWN';
// RECOMPILE: an operator re-queued a trial held in review (eval/scripts/requeue-review.ts).
export type QueueReason = 'NEW' | 'AMENDED' | 'RECOMPILE';

/** What ingestion needs to know about a stored `registry/{nctId}` document. */
export interface PreviousEntry {
  readonly sourceHash: string;
  readonly recordHash: string;
  readonly scopeStatus: ScopeStatus;
}

/** A study the registry returned this run, in scope, with its hashes. */
export interface SeenStudy {
  readonly study: RegistryStudy;
  readonly cancers: readonly Cancer[];
  readonly sourceHash: string;
  readonly recordHash: string;
}

export interface Enqueue {
  readonly nctId: string;
  readonly reason: QueueReason;
  readonly sourceHash: string;
}

export type WithdrawalSkip = 'INCOMPLETE_RUN' | 'DROP_TOO_LARGE';

export interface PlanCounts {
  seen: number;
  unchanged: number;
  new: number;
  amended: number;
  /** Same compiled content; sites, status or dates changed. Reaches patients with the next bundle. */
  updated: number;
  reinstated: number;
  withdrawn: number;
}

export interface IngestPlan {
  readonly upserts: readonly SeenStudy[];
  readonly enqueue: readonly Enqueue[];
  readonly withdraw: readonly string[];
  readonly counts: PlanCounts;
  readonly withdrawalsSkipped?: WithdrawalSkip;
}

/**
 * Below this share of the previous in-scope count, a run is treated as a registry or query
 * failure, not as hundreds of trials closing overnight, and nothing is withdrawn.
 */
export const MIN_SEEN_SHARE = 0.5;
/** The share check only applies once the scope is big enough for it to mean something. */
export const MIN_PREVIOUS_FOR_SHARE_CHECK = 20;

export function planIngest(
  previous: ReadonlyMap<string, PreviousEntry>,
  seen: readonly SeenStudy[],
  complete: boolean,
): IngestPlan {
  const counts: PlanCounts = {
    seen: seen.length,
    unchanged: 0,
    new: 0,
    amended: 0,
    updated: 0,
    reinstated: 0,
    withdrawn: 0,
  };
  const upserts: SeenStudy[] = [];
  const enqueue: Enqueue[] = [];
  const seenIds = new Set<string>();

  for (const s of seen) {
    const id = s.study.nctId;
    seenIds.add(id);
    const prev = previous.get(id);
    if (prev === undefined) {
      counts.new++;
      upserts.push(s);
      enqueue.push({ nctId: id, reason: 'NEW', sourceHash: s.sourceHash });
    } else if (prev.sourceHash !== s.sourceHash) {
      counts.amended++;
      upserts.push(s);
      enqueue.push({ nctId: id, reason: 'AMENDED', sourceHash: s.sourceHash });
    } else if (prev.scopeStatus === 'WITHDRAWN') {
      // Back in scope with the same content: its earlier compilation (or queue item) still holds.
      counts.reinstated++;
      upserts.push(s);
    } else if (prev.recordHash !== s.recordHash) {
      counts.updated++;
      upserts.push(s);
    } else {
      counts.unchanged++;
    }
  }

  const gone = [...previous]
    .filter(([id, p]) => p.scopeStatus === 'IN_SCOPE' && !seenIds.has(id))
    .map(([id]) => id)
    .sort();
  const previousInScope = [...previous.values()].filter((p) => p.scopeStatus === 'IN_SCOPE').length;

  let withdrawalsSkipped: WithdrawalSkip | undefined;
  if (!complete) withdrawalsSkipped = 'INCOMPLETE_RUN';
  else if (
    previousInScope >= MIN_PREVIOUS_FOR_SHARE_CHECK &&
    seen.length < previousInScope * MIN_SEEN_SHARE
  ) {
    withdrawalsSkipped = 'DROP_TOO_LARGE';
  }

  const withdraw = withdrawalsSkipped === undefined ? gone : [];
  counts.withdrawn = withdraw.length;
  return {
    upserts,
    enqueue,
    withdraw,
    counts,
    ...(withdrawalsSkipped === undefined ? {} : { withdrawalsSkipped }),
  };
}

export type OutOfScopeCounts = Partial<Record<OutOfScopeReason, number>>;
