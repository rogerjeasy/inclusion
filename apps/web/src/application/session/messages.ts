// The one place that turns auth failures into words people read.
import { AuthError, type AuthErrorCode } from './types';

const MESSAGES: Record<AuthErrorCode, string> = {
  'invalid-credentials': 'That email and password don’t match. Check them and try again.',
  'invalid-email': 'Enter a valid email address, like name@example.com.',
  'weak-password': 'Use a password with at least 8 characters.',
  'email-in-use': 'An account with this email already exists. Sign in instead.',
  'account-exists-with-other-provider':
    'This email is already linked to another sign-in method. Use that method to sign in.',
  'popup-closed': 'The sign-in window was closed before you finished. Try again.',
  'provider-unavailable': 'This sign-in method isn’t available yet. Use another one.',
  'invalid-phone':
    'We can’t send a code to this number. Check it, including the country code, or use another sign-in method.',
  'invalid-code': 'That code isn’t right. Check the text message and try again.',
  'code-expired': 'That code has expired. Ask for a new one.',
  'invalid-link': 'This sign-in link has expired or was already used. Ask for a new one.',
  'captcha-failed': 'We couldn’t confirm you’re not a robot. Reload the page and try again.',
  'too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
  network: 'You seem to be offline. Check your connection and try again.',
  unknown: 'Something went wrong while signing in. Try again.',
};

export function authErrorMessage(error: unknown): string {
  return MESSAGES[error instanceof AuthError ? error.code : 'unknown'];
}
