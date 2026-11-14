import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initFirebase } from './infra/firebase';
import { App } from './ui/App';

// Composition root: Firebase and App Check come up before any UI that could call a Firebase service.
initFirebase();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
