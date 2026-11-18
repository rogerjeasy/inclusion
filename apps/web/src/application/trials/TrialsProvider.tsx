import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CriteriaProgram } from '../../domain';
import type { TrialsPort, TrialsSync } from './types';

export type TrialsState = { readonly status: 'loading' } | TrialsSync;

const TrialsContext = createContext<TrialsState | null>(null);

/**
 * Amendment Watch on the web (TRI-06, contract C2): the trial list is checked on launch and again
 * whenever the page comes back into view, at most this often.
 */
export const RESYNC_INTERVAL_MS = 15 * 60_000;
const ProgramsContext = createContext<readonly CriteriaProgram[]>([]);

/**
 * Syncs the trial bundle when mounted and each time the page becomes visible again (throttled),
 * shares its status, then reads the compiled trials from the local cache (offline after the first
 * download). A failed re-check keeps the list already loaded.
 */
export function TrialsProvider({ trials, children }: { trials: TrialsPort; children: ReactNode }) {
  const [state, setState] = useState<TrialsState>({ status: 'loading' });
  const [programs, setPrograms] = useState<readonly CriteriaProgram[]>([]);

  useEffect(() => {
    let live = true;
    trials.sync().then(
      (s) => live && setState(s),
      () => live && setState({ status: 'unavailable', reason: 'offline' }),
    );
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < RESYNC_INTERVAL_MS) return;
      last = Date.now();
      trials.sync().then(
        (s) => {
          if (live && s.status === 'ready') setState(s);
        },
        () => undefined,
      );
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [trials]);

  const version = state.status === 'ready' ? state.bundle.version : null;
  useEffect(() => {
    if (version === null) return;
    let live = true;
    trials.programs().then(
      (p) => live && setPrograms(p),
      () => live && setPrograms([]),
    );
    return () => {
      live = false;
    };
  }, [trials, version]);

  return (
    <TrialsContext.Provider value={state}>
      <ProgramsContext.Provider value={programs}>{children}</ProgramsContext.Provider>
    </TrialsContext.Provider>
  );
}

export function useTrials(): TrialsState {
  const value = useContext(TrialsContext);
  if (!value) throw new Error('useTrials must be used inside <TrialsProvider>.');
  return value;
}

/** The compiled trials of the loaded bundle (public data, identical for everyone in scope). */
export function useTrialPrograms(): readonly CriteriaProgram[] {
  return useContext(ProgramsContext);
}
