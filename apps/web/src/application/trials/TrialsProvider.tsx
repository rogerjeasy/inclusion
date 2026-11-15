import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CriteriaProgram } from '../../domain';
import type { TrialsPort, TrialsSync } from './types';

export type TrialsState = { readonly status: 'loading' } | TrialsSync;

const TrialsContext = createContext<TrialsState | null>(null);
const ProgramsContext = createContext<readonly CriteriaProgram[]>([]);

/**
 * Syncs the trial bundle once when mounted and shares its status, then reads the compiled trials
 * from the local cache (offline after the first download).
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
    return () => {
      live = false;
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
