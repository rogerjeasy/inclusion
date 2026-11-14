import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFirebaseAuth, initFirebase } from './infra/firebase';
import { App } from './ui/App';

// Composition root: Firebase and App Check come up before any UI that could call a Firebase service.
// The UI receives the auth adapter through the application's AuthPort, never Firebase itself.
const { app } = initFirebase();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App auth={createFirebaseAuth(app)} />
  </StrictMode>,
);
