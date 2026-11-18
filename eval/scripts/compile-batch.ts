// Headless operator run of the console's compile loop (architecture §7.1, ADR-01). It reuses the
// console worker unchanged (`compileOne`): two ONLY_IN_CLOUD passes per trial through Firebase AI
// Logic (prompt A, then the reworded prompt B for gate G4), deterministic assembly, then a write to
// `candidates/{nctId}`. The `validateCompiled` trigger runs the gates and publishes or queues for
// review, exactly as for a console run. The model only ever sees public registry text.
//
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> [MAX_TOKENS=2000000] [DOUBLE_COMPILE=false] \
//     pnpm --filter @inclusion/eval exec tsx scripts/compile-batch.ts [maxTrials] [concurrency]
// DOUBLE_COMPILE=false compiles once per trial (half the calls): G4 is skipped and those trials
// keep the 25% human audit sample.
// Every call's token usage is metered; the run stops at MAX_TOKENS (cost cap) and prints the
// totals, including the share of input served from Gemini's prompt cache and thinking tokens.
//
// Trials with US recruiting sites are compiled first, newest registry update first.
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { DEFAULT_COMPILER_VERSION, type RegistryStudy } from '@inclusion/trials';
import { Pacer } from '../../apps/console/src/compile/pacer.ts';
import {
  compileOne,
  type Candidate,
  type LeasedItem,
  type QueuePort,
  type RegistryPort,
} from '../../apps/console/src/compile/worker.ts';
import { aiLogicCompiler } from '../../apps/console/src/infra/model.ts';
import { clientApp as app, db, Usage } from './lib/operator.ts';

const MAX = Number(process.argv[2] ?? 40);
const CONCURRENCY = Number(process.argv[3] ?? 3);
const MODEL = process.env.MODEL ?? 'gemini-4-argon';
const RPM = Number(process.env.RPM ?? 10);
/** Cost cap: the run stops once this many tokens (input + output + thinking) were used. */
const MAX_TOKENS = Number(process.env.MAX_TOKENS ?? 2_000_000);
/** Gate G4: compile every trial twice (prompt A and prompt B). Doubles the calls. */
const DOUBLE_COMPILE = process.env.DOUBLE_COMPILE !== 'false';
const OPERATOR = 'operator-script';
const usage = new Usage();

// ---- pick the trials: recruiting US sites first, then newest update ----
const reg = await db.collection('registry').where('scopeStatus', '==', 'IN_SCOPE').get();
const queued = new Set((await db.collection('compileQueue').select().get()).docs.map((d) => d.id));
const ranked = reg.docs
  .filter((d) => queued.has(d.id))
  .map((d) => {
    const s = d.data().study as RegistryStudy;
    const recruiting = s.sites.filter((x) => x.status === 'RECRUITING').length;
    return { id: d.id, recruiting, updated: s.lastUpdated ?? '' };
  })
  .filter((x) => x.recruiting > 0)
  .sort((a, b) => b.updated.localeCompare(a.updated) || b.recruiting - a.recruiting);
const picked = ranked.slice(0, MAX).map((x) => x.id);
console.log(
  `in scope: ${reg.size}, queued with recruiting sites: ${ranked.length}, compiling ${picked.length}`,
);

let next = 0;
const queue: QueuePort = {
  async lease() {
    while (next < picked.length) {
      const id = picked[next++] as string;
      const ref = db.collection('compileQueue').doc(id);
      const leased = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        const d = s.data();
        if (!d) return undefined;
        const until = d.leaseUntil as Timestamp | null | undefined;
        if (until && until.toMillis() > Date.now()) return undefined;
        const attempts = (typeof d.attempts === 'number' ? d.attempts : 0) + 1;
        tx.update(ref, {
          leasedBy: OPERATOR,
          leaseUntil: Timestamp.fromMillis(Date.now() + 5 * 60_000),
          attempts,
          lastAttemptAt: FieldValue.serverTimestamp(),
        });
        return { nctId: id, attempts } satisfies LeasedItem;
      });
      if (leased) return leased;
    }
    return undefined;
  },
  async complete(c: Candidate) {
    const batch = db.batch();
    batch.set(db.collection('candidates').doc(c.nctId), {
      ...c,
      createdBy: OPERATOR,
      createdAt: FieldValue.serverTimestamp(),
    });
    batch.delete(db.collection('compileQueue').doc(c.nctId));
    await batch.commit();
  },
  async drop(nctId) {
    await db.collection('compileQueue').doc(nctId).delete();
  },
  async release(item, code) {
    const delay = item.attempts >= 3 ? 7 * 86_400_000 : 2 ** item.attempts * 60_000;
    await db
      .collection('compileQueue')
      .doc(item.nctId)
      .update({
        leasedBy: null,
        leaseUntil: Timestamp.fromMillis(Date.now() + delay),
        lastError: code,
      });
  },
};

const registry: RegistryPort = {
  async get(nctId) {
    const d = (await db.collection('registry').doc(nctId).get()).data();
    if (!d || typeof d.sourceHash !== 'string') return undefined;
    if (d.scopeStatus !== 'IN_SCOPE' && d.scopeStatus !== 'WITHDRAWN') return undefined;
    return {
      study: d.study as RegistryStudy,
      sourceHash: d.sourceHash,
      scopeStatus: d.scopeStatus,
    };
  },
};

const deps = {
  queue,
  registry,
  model: aiLogicCompiler(app, MODEL, (u) => usage.add(u)),
  pacer: new Pacer(RPM),
};
const settings = {
  model: MODEL,
  version: DEFAULT_COMPILER_VERSION,
  rpm: RPM,
  concurrency: CONCURRENCY,
  doubleCompile: DOUBLE_COMPILE,
};
const counts = { COMPILED: 0, SKIPPED: 0, FAILED: 0 };
let quotaStreak = 0;
const worker = async () => {
  for (;;) {
    if (quotaStreak >= 5) return; // credits or quota exhausted: stop instead of spinning
    if (usage.total >= MAX_TOKENS) return; // cost cap reached
    const item = await queue.lease();
    if (!item) return;
    let o: Awaited<ReturnType<typeof compileOne>>;
    try {
      o = await compileOne(item, deps, settings);
    } catch {
      // Transient Firestore or network failure: the lease expires and the item is retried later.
      o = { kind: 'FAILED', nctId: item.nctId, code: 'NETWORK' };
    }
    counts[o.kind]++;
    quotaStreak = o.kind === 'FAILED' && o.code === 'QUOTA' ? quotaStreak + 1 : 0;
    console.log(
      new Date().toISOString(),
      o.kind,
      o.nctId,
      o.kind === 'FAILED'
        ? o.code
        : o.kind === 'COMPILED'
          ? `hard=${o.hard} soft=${o.soft} issues=${o.issues}${o.agreement === undefined ? '' : ` agreement=${o.agreement}`}`
          : '',
    );
  }
};
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log('done', counts);
console.log(
  `usage: ${usage}${usage.total >= MAX_TOKENS ? ` (stopped at the MAX_TOKENS cap of ${MAX_TOKENS})` : ''}`,
);
process.exit(0);
