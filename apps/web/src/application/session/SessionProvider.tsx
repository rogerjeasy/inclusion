// Makes the current session and the auth actions available to the UI.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthPort, Session } from './types';

interface SessionContextValue {
  session: Session;
  auth: AuthPort;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ auth, children }: { auth: AuthPort; children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  useEffect(() => auth.onSessionChange(setSession), [auth]);
  const value = useMemo(() => ({ session, auth }), [session, auth]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function useSessionContext(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>.');
  return value;
}

/** The current session. */
export const useSession = (): Session => useSessionContext().session;

/** Sign-in, sign-up, demo and sign-out actions. */
export const useAuthActions = (): AuthPort => useSessionContext().auth;
