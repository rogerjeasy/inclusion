import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { SessionProvider, type AuthPort } from '../application';
import { PageStatus } from './components';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { GuestOnly, RequireSession } from './routing/guards';
import { PATHS } from './routing/paths';
import './styles/global.css';

// The clinician viewer is lazy-loaded, contains no AI code and needs no session.
const BriefViewer = lazy(() => import('../viewer/BriefViewer'));

/** Routes without the router, so tests can mount them in a MemoryRouter. */
export function AppRoutes({ auth }: { auth: AuthPort }) {
  return (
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
            <Route path={PATHS.createAccount} element={<AuthPage mode="create" />} />
          </Route>
          <Route element={<RequireSession />}>
            <Route path={PATHS.dashboard} element={<DashboardPage />} />
          </Route>
          <Route path="*" element={<Navigate to={PATHS.home} replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export function App({ auth }: { auth: AuthPort }) {
  return (
    <BrowserRouter>
      <AppRoutes auth={auth} />
    </BrowserRouter>
  );
}
