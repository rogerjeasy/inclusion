import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFirestoreRelay } from './infra/brief';
import { createDemoPackFetcher, createFirestoreTrials } from './infra/bundle';
import { createRemoteConfig } from './infra/config';
import { createConnectivity, createCounts, createEgress } from './infra/counts';
import {
  createFirebaseAuth,
  createViewerSession,
  initFirebase,
  initViewerApp,
  recordAppCheckRefreshes,
} from './infra/firebase';
import { loadZipLookup } from './infra/geo';
import { createLedger } from './infra/ledger';
import { createAiLogicModels, createTestExplainer } from './infra/model';
import { createResultsPortal, createSmartPortal } from './infra/portal';
import { createFirestoreReports } from './infra/reports';
import { createPressure, secureRandom } from './infra/pressure';
import { createIndexedDbVault } from './infra/vault';
import { createNotifier } from './infra/notify';
import { createWebAuthnLock } from './infra/lock';
import { createTextLocator } from './infra/textDetect';
import { createBrowserPreferences } from './infra/preferences';
import { createPwaUpdates } from './infra/pwa';
import { createHostedShowcase } from './infra/showcase';
import {
  createFirestoreMailbox,
  createHearthCrypto,
  createMemoryMailbox,
  createWebRtcLinks,
} from './infra/hearth';
import { createFirestorePush, createWebPushMessaging, readVapidKey } from './infra/push';
import { App } from './ui/App';

// Composition root: Firebase and App Check come up before any UI that could call a Firebase service.
// The UI receives adapters through application ports, never SDKs or browser storage.
const { app, appCheck } = initFirebase();
// The privacy ledger is created first, so every adapter below records its requests in it.
const ledger = createLedger();
recordAppCheckRefreshes(appCheck, ledger);
// The egress module: every request below that it carries is on the ledger before it leaves.
const egress = createEgress(ledger);
const config = createRemoteConfig(app, ledger, __APP_VERSION__);
void config.refresh();
// Cost control: development and test builds never reach the paid cloud model unless explicitly
// asked to (VITE_AI_LIVE=true); the on-device model and the demo pack cost nothing.
const cloudModelAllowed = import.meta.env.PROD || import.meta.env.VITE_AI_LIVE === 'true';
const vaults = createIndexedDbVault;
const notifier = createNotifier();
const demoPack = createDemoPackFetcher(ledger);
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
        results: {
          portal: createResultsPortal(egress),
          // Public text only (PublicTestPrompt): PREFER_IN_CLOUD, on-device fallback, then the glossary.
          explainer: createTestExplainer(app, ledger, { cloudAllowed: () => cloudModelAllowed }),
        },
        patient: {
          openVault: vaults,
          demoPack,
          ledger,
          judge: models.judge,
          device: models.device,
          // The clinician's reply is written by a throwaway anonymous user of a separate app.
          relay: createFirestoreRelay(
            app,
            ledger,
            createViewerSession(() => initViewerApp()),
          ),
          portal: createSmartPortal(ledger),
          reports: createFirestoreReports(app, ledger),
          pressure: createPressure(app, ledger),
          counts: createCounts(app, egress),
          connectivity: createConnectivity(egress),
          notifier,
          lock: createWebAuthnLock(),
          textLocator: createTextLocator(),
          random: secureRandom,
          zip: loadZipLookup,
          now: () => new Date(),
        },
        // Hearth (PRV-14): capability mailboxes on Firestore, keys and sealing on Web Crypto.
        hearth: {
          crypto: createHearthCrypto(),
          mailbox: createFirestoreMailbox(app, egress, ledger),
          demoMailbox: () => createMemoryMailbox(ledger),
          openVault: vaults,
          device: models.device,
          notifier,
          demoPack,
          now: () => new Date(),
          // The direct link: RTCPeerConnection, public STUN only, every frame through egress.
          direct: createWebRtcLinks(egress, ledger),
          // Content-free push: a generic notice when the app is closed (VAPID key from env).
          push: {
            messaging: createWebPushMessaging(app, egress, readVapidKey()),
            store: createFirestorePush(app, egress),
          },
        },
      }}
    />
  </StrictMode>,
);
