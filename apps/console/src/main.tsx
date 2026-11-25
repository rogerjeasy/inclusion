// Composition root of the compiler and reviewer console (architecture §4, ADR-01).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getFirestore } from 'firebase/firestore';
import { runDrift } from './compile/drift';
import { Pacer } from './compile/pacer';
import { runCompiler } from './compile/worker';
import { initFirebase } from './firebase/app';
import { consoleAuth } from './infra/auth';
import { driftEnabled, driftSampleNow, firestoreDriftQueue, loadDriftReports } from './infra/drift';
import { aiLogicCompiler } from './infra/model';
import { aiLogicTriageCompiler, firestoreTriageStore } from './infra/triage';
import { compileTriage } from './compile/triage';
import shippedTriageJson from '../../../packages/conformance/records/triage-program-1.json';
import type { TriageProgram1 } from '@inclusion/trials/triage';
import { firestoreQueue, firestoreRegistry } from './infra/queue';
import { firestoreReports, firestoreReview } from './infra/review';
import { loadSettings } from './infra/settings';
import { buildBundleNow, loadStats, revalidateNow, runIngestNow } from './infra/stats';
import { firestoreUsage } from './infra/usage';
import { App, type AppDeps } from './ui/App';
import './ui/styles.css';

const { app } = initFirebase();
const db = getFirestore(app);
/** The triage program the apps ship (its public sources seed every new compile). */
const shippedTriage = shippedTriageJson as unknown as TriageProgram1;

const review = firestoreReview(db, app);
const reports = firestoreReports(db, app);
const usage = firestoreUsage(db);

const deps: AppDeps = {
  auth: consoleAuth(app),
  review: () => review,
  reports: () => reports,
  usage: () => usage,
  drift: (uid, admin) => {
    const queue = firestoreDriftQueue(db, uid);
    return {
      enabled: () => driftEnabled(app),
      reports: () => loadDriftReports(db),
      waiting: async () => (await queue.probes()).length,
      ...(admin
        ? {
            admin: {
              sample: () => driftSampleNow(app),
              recompile: async (signal, onOutcome) => {
                const settings = await loadSettings(app);
                await runDrift(
                  {
                    drift: queue,
                    registry: firestoreRegistry(db),
                    model: aiLogicCompiler(app, settings.model),
                    pacer: new Pacer(settings.rpm),
                  },
                  settings.model,
                  signal,
                  onOutcome,
                );
              },
            },
          }
        : {}),
    };
  },
  compiler: (uid) => ({
    loadStats: () => loadStats(db),
    loadSettings: () => loadSettings(app),
    runIngest: () => runIngestNow(app),
    revalidate: () => revalidateNow(app),
    buildBundle: () => buildBundleNow(app),
    compile: (settings, signal, onOutcome) =>
      runCompiler(
        {
          queue: firestoreQueue(db, uid),
          registry: firestoreRegistry(db),
          model: aiLogicCompiler(app, settings.model),
          pacer: new Pacer(settings.rpm),
        },
        settings,
        signal,
        onOutcome,
      ),
    // Daily Pulse: public CDC and NCI excerpts in, a gated triage-program-1 candidate out.
    triage: {
      shippedRevision: shippedTriage.revision,
      sources: shippedTriage.sources.length,
      compile: async () => {
        const settings = await loadSettings(app);
        return compileTriage(
          {
            model: aiLogicTriageCompiler(app, settings.model),
            store: firestoreTriageStore(db, uid),
          },
          {
            compiledAt: new Date().toISOString().slice(0, 10),
            scale: shippedTriage.scale,
            symptoms: shippedTriage.symptoms,
            sources: shippedTriage.sources,
            ...(shippedTriage.tips && { tips: shippedTriage.tips }),
          },
          settings.model,
          shippedTriage.revision,
        );
      },
    },
  }),
};

const root = document.getElementById('root');
if (root === null) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <App deps={deps} />
  </StrictMode>,
);
