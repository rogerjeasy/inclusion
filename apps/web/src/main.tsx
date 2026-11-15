import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFirestoreRelay } from './infra/brief';
import { createFirestoreTrials } from './infra/bundle';
import { createRemoteConfig } from './infra/config';
import { createFirebaseAuth, initFirebase } from './infra/firebase';
import { loadZipLookup } from './infra/geo';
import { createLedger } from './infra/ledger';
import { createAiLogicModels } from './infra/model';
import { createSmartPortal } from './infra/portal';
import { createFirestoreReports } from './infra/reports';
import { createIndexedDbVault } from './infra/vault';
import { createBrowserPreferences } from './infra/preferences';
import { createPwaUpdates } from './infra/pwa';
import { createSampleShowcase } from './infra/showcase';
import { App } from './ui/App';

// Composition root: Firebase and App Check come up before any UI that could call a Firebase service.
// The UI receives adapters through application ports, never SDKs or browser storage.
const { app } = initFirebase();
// The privacy ledger is created first, so every adapter below records its requests in it.
const ledger = createLedger();
const config = createRemoteConfig(app, ledger);
void config.refresh();
const models = createAiLogicModels(app, ledger, {
  judgeCloudModel: config.judgeCloudModel,
  judgeTimeoutMs: config.judgeTimeoutMs,
  cloudBackupEnabled: config.cloudBackupEnabled,
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      services={{
        auth: createFirebaseAuth(app),
        updates: createPwaUpdates(),
        preferences: createBrowserPreferences(),
        showcase: createSampleShowcase(),
        trials: createFirestoreTrials(app, ledger),
        patient: {
          openVault: createIndexedDbVault,
          ledger,
          judge: models.judge,
          device: models.device,
          relay: createFirestoreRelay(app, ledger),
          portal: createSmartPortal(ledger),
          reports: createFirestoreReports(app, ledger),
          zip: loadZipLookup,
          now: () => new Date(),
        },
      }}
    />
  </StrictMode>,
);
