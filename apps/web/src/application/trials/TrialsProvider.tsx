import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { TrialsPort, TrialsSync } from './types';

export type TrialsState = { readonly status: 'loading' } | TrialsSync;

const TrialsContext = createContext<TrialsState | null>(null);

/** Syncs the trial bundle once when mounted (the dashboard) and shares its status. */
export function TrialsProvider({ trials, children }: { trials: TrialsPort; children: ReactNode }) {
  const [state, setState] = useState<TrialsState>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    trials.sync().then(
      (s) => live && setState(s),
      () => live && setState({ status: 'unavailable', reason: 'offline' }),
    );
    return () => {
      live = false;
    };
  }, [trials]);

  return <TrialsContext.Provider value={state}>{children}</TrialsContext.Provider>;
}

export function useTrials(): TrialsState {
  const value = useContext(TrialsContext);
  if (!value) throw new Error('useTrials must be used inside <TrialsProvider>.');
  return value;
}
