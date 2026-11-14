import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFirestoreTrials } from './infra/bundle';
import { createFirebaseAuth, initFirebase } from './infra/firebase';
import { createBrowserPreferences } from './infra/preferences';
import { createPwaUpdates } from './infra/pwa';
import { createSampleShowcase } from './infra/showcase';
import { App } from './ui/App';

// Composition root: Firebase and App Check come up before any UI that could call a Firebase service.
// The UI receives adapters through application ports, never SDKs or browser storage.
const { app } = initFirebase();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      services={{
        auth: createFirebaseAuth(app),
        updates: createPwaUpdates(),
        preferences: createBrowserPreferences(),
        showcase: createSampleShowcase(),
        trials: createFirestoreTrials(app),
      }}
    />
  </StrictMode>,
);
