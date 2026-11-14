import { translatorFor } from '../i18n';
import { authErrorMessage } from './messages';
import { AuthError, isActive } from './types';
import {
  hasErrors,
  normalizePhone,
  validateCode,
  validateCredentials,
  validatePhone,
} from './validation';

const t = translatorFor('en');

describe('validateCredentials', () => {
  it('accepts a valid sign-in', () => {
    expect(hasErrors(validateCredentials('rosa@example.com', 'x', 'sign-in'))).toBe(false);
  });
  it('flags a malformed email and an empty password', () => {
    const errors = validateCredentials('rosa@', '', 'sign-in');
    expect(errors.email).toBe('validation.email');
    expect(errors.password).toBe('validation.passwordRequired');
    expect(hasErrors(errors)).toBe(true);
  });
  it('requires 8 characters only when creating an account', () => {
    const created = validateCredentials('a@b.co', 'short', 'create');
    expect(created.password && t(created.password)).toBe(
      'Use a password with at least 8 characters.',
    );
    expect(validateCredentials('a@b.co', 'short', 'sign-in').password).toBeUndefined();
  });
});

describe('phone validation', () => {
  it('normalizes common formats to E.164', () => {
    expect(normalizePhone('+1 (555) 123-4567')).toBe('+15551234567');
    expect(validatePhone('+41 79 123 45 67')).toBeUndefined();
  });
  it('requires the country code', () => {
    expect(validatePhone('555 123 4567')).toBe('validation.phone');
  });
  it('accepts only a 6-digit code', () => {
    expect(validateCode(' 123456 ')).toBeUndefined();
    expect(validateCode('12345')).toBe('validation.code');
  });
});

describe('authErrorMessage', () => {
  it('maps a known code to its message', () => {
    expect(t(authErrorMessage(new AuthError('email-in-use')))).toMatch(/already exists/);
  });
  it('falls back for anything else, without leaking internals', () => {
    expect(t(authErrorMessage(new Error('auth/internal-error: stack…')))).toBe(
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
