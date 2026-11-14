import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { PATHS } from '../routing/paths';

/** After a successful sign-in or demo start: open the dashboard, replacing the auth page in history. */
export function useGoToDashboard() {
  const navigate = useNavigate();
  return useCallback(
    (succeeded: boolean) => {
      if (succeeded) navigate(PATHS.dashboard, { replace: true });
    },
    [navigate],
  );
}
