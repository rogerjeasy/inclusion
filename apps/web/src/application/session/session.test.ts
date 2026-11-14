import { AuthError, isActive } from './types';
import { authErrorMessage } from './messages';
import { hasErrors, validateCredentials } from './validation';

describe('validateCredentials', () => {
  it('accepts a valid sign-in', () => {
    expect(validateCredentials('rosa@example.com', 'x', 'sign-in')).toEqual({});
  });
  it('flags a malformed email and an empty password', () => {
    const errors = validateCredentials('rosa@', '', 'sign-in');
    expect(errors.email).toMatch(/valid email/);
    expect(errors.password).toMatch(/Enter your password/);
    expect(hasErrors(errors)).toBe(true);
  });
  it('requires 8 characters only when creating an account', () => {
    expect(validateCredentials('a@b.co', 'short', 'create').password).toMatch(/at least 8/);
    expect(validateCredentials('a@b.co', 'short', 'sign-in').password).toBeUndefined();
  });
});

describe('authErrorMessage', () => {
  it('maps a known code to its message', () => {
    expect(authErrorMessage(new AuthError('email-in-use'))).toMatch(/already exists/);
  });
  it('falls back for anything else, without leaking internals', () => {
    expect(authErrorMessage(new Error('auth/internal-error: stack…'))).toBe(
      'Something went wrong while signing in. Try again.',
    );
  });
});

describe('isActive', () => {
  it('is true for demo and account sessions only', () => {
    expect(isActive({ status: 'demo', uid: 'u' })).toBe(true);
    expect(isActive({ status: 'loading' })).toBe(false);
    expect(isActive({ status: 'signed-out' })).toBe(false);
  });
});
