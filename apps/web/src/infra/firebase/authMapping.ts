// Pure mapping from Firebase Auth shapes to the application's session model. No SDK imports.
import type { AccountProvider, AuthErrorCode, Session } from '../../application';

/** The subset of firebase/auth `User` this module reads. */
export interface UserLike {
  uid: string;
  isAnonymous: boolean;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  providerData: ReadonlyArray<{ providerId: string }>;
}

const PROVIDERS: Record<string, AccountProvider> = {
  password: 'password',
  phone: 'phone',
  'google.com': 'google',
  'apple.com': 'apple',
};

export function toSession(user: UserLike | null): Session {
  if (!user) return { status: 'signed-out' };
  if (user.isAnonymous) return { status: 'demo', uid: user.uid };
  return {
    status: 'account',
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
    providers: user.providerData
      .map((p) => PROVIDERS[p.providerId])
      .filter((p): p is AccountProvider => p !== undefined),
  };
}

const ERROR_CODES: Record<string, AuthErrorCode> = {
  'auth/invalid-credential': 'invalid-credentials',
  'auth/invalid-login-credentials': 'invalid-credentials',
  'auth/wrong-password': 'invalid-credentials',
  'auth/user-not-found': 'invalid-credentials', // never reveal whether an email has an account
  'auth/invalid-email': 'invalid-email',
  'auth/weak-password': 'weak-password',
  'auth/password-does-not-meet-requirements': 'weak-password',
  'auth/email-already-in-use': 'email-in-use',
  'auth/account-exists-with-different-credential': 'account-exists-with-other-provider',
  'auth/popup-closed-by-user': 'popup-closed',
  'auth/cancelled-popup-request': 'popup-closed',
  'auth/operation-not-allowed': 'provider-unavailable',
  'auth/admin-restricted-operation': 'provider-unavailable',
  'auth/invalid-phone-number': 'invalid-phone',
  'auth/missing-phone-number': 'invalid-phone',
  'auth/invalid-verification-code': 'invalid-code',
  'auth/missing-verification-code': 'invalid-code',
  'auth/code-expired': 'code-expired',
  'auth/invalid-action-code': 'invalid-link',
  'auth/expired-action-code': 'invalid-link',
  'auth/captcha-check-failed': 'captcha-failed',
  'auth/too-many-requests': 'too-many-requests',
  'auth/quota-exceeded': 'too-many-requests',
  'auth/network-request-failed': 'network',
};

/** The `auth/...` code of a Firebase error, or '' for anything else. */
export function firebaseErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
}

export function toAuthErrorCode(error: unknown): AuthErrorCode {
  return ERROR_CODES[firebaseErrorCode(error)] ?? 'unknown';
}
