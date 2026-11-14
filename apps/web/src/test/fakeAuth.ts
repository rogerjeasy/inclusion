// An in-memory AuthPort for UI tests. Each startDemo() creates a new uid, like Firebase does.
import { vi } from 'vitest';
import { AuthError, type AuthPort, type Session } from '../application';

export function fakeAuth(initial: Session = { status: 'signed-out' }) {
  let session = initial;
  let demoCount = 0;
  let remembered: string | null = null;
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
    sendPhoneCode: vi.fn(async (phoneNumber: string) => ({
      confirm: vi.fn(async (code: string) => {
        if (code !== '123456') throw new AuthError('invalid-code');
        set({ ...account(phoneNumber), email: null, providers: ['phone'] } as Session);
      }),
    })),
    sendEmailLink: vi.fn(async (email: string) => {
      remembered = email;
    }),
    isEmailLink: vi.fn((url: string) => url.includes('oobCode=')),
    rememberedEmailForLink: vi.fn(() => remembered),
    completeEmailLink: vi.fn(async (email: string) => set(account(email))),
    setLanguage: vi.fn(),
    signOut: vi.fn(async () => set({ status: 'signed-out' })),
  } satisfies AuthPort;

  return {
    port,
    set,
    current: () => session,
    remember: (email: string | null) => {
      remembered = email;
    },
  };
}
