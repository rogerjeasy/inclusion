// New-version handling. The service worker (src/infra/pwa) downloads a new version in the
// background; the person decides when to switch, so an update never interrupts their work.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface AppUpdatePort {
  /** Calls `listener` once a new version has been downloaded and is waiting. Returns unsubscribe. */
  onUpdateReady(listener: () => void): () => void;
  /** Switches to the waiting version and reloads the page. */
  applyUpdate(): Promise<void>;
}

interface AppUpdateState {
  ready: boolean;
  apply: () => Promise<void>;
  dismiss: () => void;
}

const AppUpdateContext = createContext<AppUpdateState | null>(null);

export function AppUpdateProvider({
  updates,
  children,
}: {
  updates: AppUpdatePort;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => updates.onUpdateReady(() => setReady(true)), [updates]);
  const value = useMemo(
    () => ({
      ready: ready && !dismissed,
      apply: () => updates.applyUpdate(),
      dismiss: () => setDismissed(true),
    }),
    [ready, dismissed, updates],
  );
  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>;
}

export function useAppUpdate(): AppUpdateState {
  const value = useContext(AppUpdateContext);
  if (!value) throw new Error('useAppUpdate must be used inside <AppUpdateProvider>.');
  return value;
}
