import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFirestoreRelay } from './infra/brief';
import { createDemoPackFetcher, createFirestoreTrials } from './infra/bundle';
import { createRemoteConfig } from './infra/config';
import { createFirebaseAuth, initFirebase } from './infra/firebase';
import { loadZipLookup } from './infra/geo';
import { createLedger } from './infra/ledger';
import { createAiLogicModels } from './infra/model';
import { createSmartPortal } from './infra/portal';
import { createFirestoreReports } from './infra/reports';
import { createPressure, secureRandom } from './infra/pressure';
import { createIndexedDbVault } from './infra/vault';
import { createBrowserPreferences } from './infra/preferences';
import { createPwaUpdates } from './infra/pwa';
import { createHostedShowcase } from './infra/showcase';
import { App } from './ui/App';

// Composition root: Firebase and App Check come up before any UI that could call a Firebase service.
// The UI receives adapters through application ports, never SDKs or browser storage.
const { app } = initFirebase();
// The privacy ledger is created first, so every adapter below records its requests in it.
const ledger = createLedger();
const config = createRemoteConfig(app, ledger, __APP_VERSION__);
void config.refresh();
// Cost control: development and test builds never reach the paid cloud model unless explicitly
// asked to (VITE_AI_LIVE=true); the on-device model and the demo pack cost nothing.
const cloudModelAllowed = import.meta.env.PROD || import.meta.env.VITE_AI_LIVE === 'true';
const models = createAiLogicModels(app, ledger, {
  judgeCloudModel: () => config.settings().judgeCloudModel,
  judgeTimeoutMs: () => config.settings().judgeTimeoutMs,
  judgePromptVersion: () => config.settings().judgePromptVersion,
  cloudBackupEnabled: () => cloudModelAllowed && config.settings().cloudBackupEnabled,
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      services={{
        auth: createFirebaseAuth(app),
        updates: createPwaUpdates(),
        config,
        preferences: createBrowserPreferences(),
        showcase: createHostedShowcase(ledger),
        trials: createFirestoreTrials(app, ledger, () => config.settings().bundleMaxAgeDays),
        patient: {
          openVault: createIndexedDbVault,
          demoPack: createDemoPackFetcher(ledger),
          ledger,
          judge: models.judge,
          device: models.device,
          relay: createFirestoreRelay(app, ledger),
          portal: createSmartPortal(ledger),
          reports: createFirestoreReports(app, ledger),
          pressure: createPressure(app, ledger),
          random: secureRandom,
          zip: loadZipLookup,
          now: () => new Date(),
        },
      }}
    />
  </StrictMode>,
);
