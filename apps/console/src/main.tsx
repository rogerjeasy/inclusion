import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initFirebase } from './firebase/app';

initFirebase();

// Compiler and reviewer console: drains the compile queue via AI Logic (ONLY_IN_CLOUD),
// reviews flagged trials, publishes. Admin/reviewer custom claims required (Firebase Auth).
function App() {
  return (
    <main>
      <h1>Inclusion Console</h1>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
