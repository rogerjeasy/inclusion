// Composition root of the compiler and reviewer console (architecture §4, ADR-01).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getFirestore } from 'firebase/firestore';
import { Pacer } from './compile/pacer';
import { runCompiler } from './compile/worker';
import { initFirebase } from './firebase/app';
import { consoleAuth } from './infra/auth';
import { aiLogicCompiler } from './infra/model';
import { firestoreQueue, firestoreRegistry } from './infra/queue';
import { firestoreReview } from './infra/review';
import { loadSettings } from './infra/settings';
import { buildBundleNow, loadStats, revalidateNow, runIngestNow } from './infra/stats';
import { App, type AppDeps } from './ui/App';
import './ui/styles.css';

const { app } = initFirebase();
const db = getFirestore(app);

const review = firestoreReview(db, app);

const deps: AppDeps = {
  auth: consoleAuth(app),
  review: () => review,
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
  }),
};

const root = document.getElementById('root');
if (root === null) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <App deps={deps} />
  </StrictMode>,
);
