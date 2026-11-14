// An in-memory AuthPort for UI tests. Each startDemo() creates a new uid, like Firebase does.
import { vi } from 'vitest';
import type { AuthPort, Session } from '../application';

export function fakeAuth(initial: Session = { status: 'signed-out' }) {
  let session = initial;
  let demoCount = 0;
  const listeners = new Set<(s: Session) => void>();
  const set = (next: Session) => {
    session = next;
    listeners.forEach((l) => l(session));
  };
  const account = (email: string): Session => ({
    status: 'account',
    uid: `acct-${email}`,
    email,
    displayName: null,
    emailVerified: false,
    providers: ['password'],
  });

  const port = {
    onSessionChange: vi.fn((listener: (s: Session) => void) => {
      listeners.add(listener);
      listener(session);
      return () => listeners.delete(listener);
    }),
    startDemo: vi.fn(async () => set({ status: 'demo', uid: `demo-${++demoCount}` })),
    signInWithEmail: vi.fn(async (email: string) => set(account(email))),
    createAccountWithEmail: vi.fn(async (email: string) => set(account(email))),
    signInWithProvider: vi.fn(async () => set(account('provider@example.com'))),
    sendPasswordReset: vi.fn(async () => {}),
    signOut: vi.fn(async () => set({ status: 'signed-out' })),
  } satisfies AuthPort;

  return { port, set, current: () => session };
}
