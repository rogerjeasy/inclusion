import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { isActive, useSession } from '../../application';
import { PageStatus } from '../components/PageStatus';
import { PATHS } from './paths';

/** Routes behind this need a session (an account or a demo instance). */
export function RequireSession() {
  const session = useSession();
  const location = useLocation();
  if (session.status === 'loading') return <PageStatus />;
  if (!isActive(session))
    return <Navigate to={PATHS.home} replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Landing and sign-in pages: someone already signed in goes straight to the dashboard. */
export function GuestOnly() {
  const session = useSession();
  if (session.status === 'loading') return <PageStatus />;
  if (isActive(session)) return <Navigate to={PATHS.dashboard} replace />;
  return <Outlet />;
}
