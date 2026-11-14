import { lazy, Suspense, useCallback } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import {
  AppUpdateProvider,
  PreferencesProvider,
  SessionProvider,
  ShowcaseProvider,
  TrialsProvider,
  type AppUpdatePort,
  type AuthPort,
  type Language,
  type PreferencesPort,
  type ShowcasePort,
  type TrialsPort,
} from '../application';
import { PageStatus, UpdateBanner } from './components';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { FinishEmailLinkPage } from './pages/FinishEmailLinkPage';
import { LandingPage } from './pages/LandingPage';
import { PhoneSignInPage } from './pages/PhoneSignInPage';
import { GuestOnly, RequireSession } from './routing/guards';
import { PATHS } from './routing/paths';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './styles/index.css';

// The clinician viewer is lazy-loaded, contains no AI code and needs no session.
const BriefViewer = lazy(() => import('../viewer/BriefViewer'));

/** Everything the UI needs from outside, wired in main.tsx (and faked in tests). */
export interface AppServices {
  auth: AuthPort;
  updates: AppUpdatePort;
  preferences: PreferencesPort;
  showcase: ShowcasePort;
  trials: TrialsPort;
}

/** Routes without the router, so tests can mount them in a MemoryRouter. */
export function AppRoutes({
  services: { auth, updates, preferences, showcase, trials },
}: {
  services: AppServices;
}) {
  // Firebase's emails and SMS (verification, reset, sign-in links, codes) follow the app language.
  const syncAuthLanguage = useCallback((language: Language) => auth.setLanguage(language), [auth]);
  return (
    <PreferencesProvider preferences={preferences} onLanguageChange={syncAuthLanguage}>
      <AppUpdateProvider updates={updates}>
        <ShowcaseProvider showcase={showcase}>
          <UpdateBanner />
          <Suspense fallback={<PageStatus />}>
            <Routes>
              <Route path={PATHS.brief} element={<BriefViewer />} />
              <Route
                element={
                  <SessionProvider auth={auth}>
                    <Outlet />
                  </SessionProvider>
                }
              >
                <Route element={<GuestOnly />}>
                  <Route path={PATHS.home} element={<LandingPage />} />
                  <Route path={PATHS.signIn} element={<AuthPage mode="sign-in" />} />
                  <Route path={PATHS.phoneSignIn} element={<PhoneSignInPage />} />
                  <Route path={PATHS.createAccount} element={<AuthPage mode="create" />} />
                </Route>
                {/* Outside GuestOnly: opening a sign-in link replaces whatever session is open. */}
                <Route path={PATHS.finishEmailLink} element={<FinishEmailLinkPage />} />
                <Route element={<RequireSession />}>
                  <Route
                    path={PATHS.dashboard}
                    element={
                      <TrialsProvider trials={trials}>
                        <DashboardPage />
                      </TrialsProvider>
                    }
                  />
                </Route>
                <Route path="*" element={<Navigate to={PATHS.home} replace />} />
              </Route>
            </Routes>
          </Suspense>
        </ShowcaseProvider>
      </AppUpdateProvider>
    </PreferencesProvider>
  );
}

export function App({ services }: { services: AppServices }) {
  return (
    <BrowserRouter>
      <AppRoutes services={services} />
    </BrowserRouter>
  );
}
