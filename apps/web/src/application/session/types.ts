// Session model and the auth port. Pure types: no Firebase here (src/infra implements AuthPort).

export type SignInProvider = 'google' | 'apple';
export type AccountProvider = 'password' | SignInProvider;

/**
 * Who is using the app.
 * - `demo`: an anonymous Firebase user. Every "Try the demo" tap creates a new one, so demo
 *   instances never share data. Demo screens show synthetic patients only.
 * - `account`: a permanent account (email/password, Google or Apple).
 */
export type Session =
  | { readonly status: 'loading' }
  | { readonly status: 'signed-out' }
  | { readonly status: 'demo'; readonly uid: string }
  | {
      readonly status: 'account';
      readonly uid: string;
      readonly email: string | null;
      readonly displayName: string | null;
      readonly emailVerified: boolean;
      readonly providers: readonly AccountProvider[];
    };

export type ActiveSession = Extract<Session, { status: 'demo' | 'account' }>;

export const isActive = (s: Session): s is ActiveSession =>
  s.status === 'demo' || s.status === 'account';

export type AuthErrorCode =
  | 'invalid-credentials'
  | 'invalid-email'
  | 'weak-password'
  | 'email-in-use'
  | 'account-exists-with-other-provider'
  | 'popup-closed'
  | 'provider-unavailable'
  | 'too-many-requests'
  | 'network'
  | 'unknown';

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    cause?: unknown,
  ) {
    super(code, { cause });
    this.name = 'AuthError';
  }
}

/** Everything the app needs from an identity provider. Implemented by src/infra/firebase/auth.ts. */
export interface AuthPort {
  /** Calls `listener` now and on every change. Returns an unsubscribe function. */
  onSessionChange(listener: (session: Session) => void): () => void;
  /** Ends any current session, then starts a brand-new, isolated demo instance. */
  startDemo(): Promise<void>;
  signInWithEmail(email: string, password: string): Promise<void>;
  createAccountWithEmail(email: string, password: string): Promise<void>;
  signInWithProvider(provider: SignInProvider): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  /** Signs out. A demo instance is deleted, not just signed out of. */
  signOut(): Promise<void>;
}
