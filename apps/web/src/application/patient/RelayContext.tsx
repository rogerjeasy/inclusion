import { createContext, useContext, type ReactNode } from 'react';
import type { BriefRelayPort } from './ports';

const RelayContext = createContext<BriefRelayPort | null>(null);

/** The encrypted brief relay, for the clinician viewer (which has no session or vault). */
export function RelayProvider({ relay, children }: { relay: BriefRelayPort; children: ReactNode }) {
  return <RelayContext.Provider value={relay}>{children}</RelayContext.Provider>;
}

export function useRelay(): BriefRelayPort {
  const r = useContext(RelayContext);
  if (!r) throw new Error('useRelay must be used inside <RelayProvider>.');
  return r;
}
