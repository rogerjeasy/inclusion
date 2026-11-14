import { useCallback, useState } from 'react';
import { authErrorMessage } from '../../application';

/**
 * Runs an async action with busy and error state, so every button and form handles
 * double-submits and failures the same way. Returns true when the action succeeded.
 */
export function useAsyncAction(toMessage: (error: unknown) => string = authErrorMessage) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (action: () => Promise<void>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        await action();
        return true;
      } catch (e) {
        setError(toMessage(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toMessage],
  );

  return { run, busy, error, clearError: () => setError(null) };
}
