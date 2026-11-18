// Headless operator run of the compiler drift monitor (OPS-07, ADR-01): recompiles today's drift
// probes with the console's own loop (`runDrift`) through Firebase AI Logic (ONLY_IN_CLOUD), then
// writes each recompile to `driftCandidates/{nctId}`, where the checkDrift trigger compares it with
// the published program. Public registry text only.
//
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/eval exec tsx scripts/drift-run.ts
//
// Spends at most one AI call per probe, and probes exist only when Remote Config
// `drift_monitor_enabled` is on (the nightly driftSample function queues them, at most 20).
import { FieldValue } from 'firebase-admin/firestore';
import type { RegistryStudy } from '@inclusion/trials';
import { runDrift, type DriftQueuePort } from '../../apps/console/src/compile/drift.ts';
import { Pacer } from '../../apps/console/src/compile/pacer.ts';
import type { RegistryPort } from '../../apps/console/src/compile/worker.ts';
import { aiLogicCompiler } from '../../apps/console/src/infra/model.ts';
import { clientApp as app, db, Usage } from './lib/operator.ts';

const MODEL = process.env.MODEL ?? 'gemini-4-argon';
const RPM = Number(process.env.RPM ?? 10);
const OPERATOR = 'operator-script';
const usage = new Usage();
const today = new Date().toISOString().slice(0, 10);

const drift: DriftQueuePort = {
  async probes() {
    const snap = await db.collection('driftProbes').where('day', '==', today).get();
    return snap.docs.map((d) => ({
      nctId: d.id,
      day: String(d.get('day')),
      sourceHash: String(d.get('sourceHash')),
      compilerVersion: String(d.get('compilerVersion')),
    }));
  },
  async complete(c) {
    await db
      .collection('driftCandidates')
      .doc(c.nctId)
      .create({ ...c, createdBy: OPERATOR, createdAt: FieldValue.serverTimestamp() });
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

const probes = await drift.probes();
console.log(`drift probes for ${today}: ${probes.length}`);
const counts = { RECOMPILED: 0, SKIPPED: 0, FAILED: 0 };
await runDrift(
  {
    drift,
    registry,
    model: aiLogicCompiler(app, MODEL, (u) => usage.add(u)),
    pacer: new Pacer(RPM),
  },
  MODEL,
  new AbortController().signal,
  (o) => {
    counts[o.kind]++;
    console.log(new Date().toISOString(), o.kind, o.nctId, o.kind === 'FAILED' ? o.code : '');
  },
);
console.log('done', counts);
console.log(`usage: ${usage}`);
process.exit(0);
