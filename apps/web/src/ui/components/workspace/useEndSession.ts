import { useNavigate } from 'react-router-dom';
import { useAuthActions, usePatient, useSession } from '../../../application';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PATHS } from '../../routing/paths';

/** Sign out, or end a demo: its vault is erased first, then the anonymous user (AGENTS.md §2.3). */
export function useEndSession() {
  const session = useSession();
  const auth = useAuthActions();
  const patient = usePatient();
  const navigate = useNavigate();
  const { run, busy, error } = useAsyncAction();
  const isDemo = session.status === 'demo';
  const end = async () => {
    if (isDemo) await patient.actions.wipe();
    if (await run(() => auth.signOut())) navigate(PATHS.home, { replace: true });
  };
  return { end, busy, error, isDemo };
}
