// Dev-only preview of the signed-in console with synthetic data and no Firebase:
//   pnpm dev:console, then open /preview.html?as=admin (or ?as=reviewer)
// Used to check every screen at 320–1440 px without a staff login (AGENTS.md §3.8).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import { App } from '../ui/App';
import '../ui/styles.css';
import { sampleCompiler, sampleExtras, sampleReview } from './samples';

const as = new URLSearchParams(location.search).get('as') === 'reviewer' ? 'reviewer' : 'admin';
const session: StaffSession = {
  state: 'signedIn',
  staff: {
    uid: 'preview',
    email: 'preview@example.org',
    admin: as === 'admin',
    reviewer: as === 'reviewer',
  },
};
const auth: ConsoleAuth = {
  watch: (cb: (s: StaffSession) => void) => {
    cb(session);
    return () => undefined;
  },
  signIn: async () => undefined,
  signOut: async () => undefined,
};
const review = sampleReview().port;

const root = document.getElementById('root');
if (root === null) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <App
      deps={{ auth, compiler: () => sampleCompiler(), review: () => review, ...sampleExtras() }}
    />
  </StrictMode>,
);
