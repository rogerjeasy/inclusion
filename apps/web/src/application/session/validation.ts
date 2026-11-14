// Client-side checks, shown before any network call. Firebase validates again.
// Results are catalog messages, so they are shown in the person's language.
import type { Message } from '../i18n';

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164 = /^\+[1-9]\d{7,14}$/;

export interface CredentialErrors {
  email?: Message | undefined;
  password?: Message | undefined;
}

export function validateEmail(input: string): Message | undefined {
  return EMAIL.test(input.trim()) ? undefined : 'validation.email';
}

export function validateCredentials(
  email: string,
  password: string,
  mode: 'sign-in' | 'create',
): CredentialErrors {
  const errors: CredentialErrors = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  if (password.length === 0) errors.password = 'validation.passwordRequired';
  else if (mode === 'create' && password.length < MIN_PASSWORD_LENGTH)
    errors.password = { key: 'validation.passwordLength', params: { min: MIN_PASSWORD_LENGTH } };
  return errors;
}

export const hasErrors = (errors: CredentialErrors): boolean =>
  Object.values(errors).some((e) => e !== undefined);

/** Strips spaces, dashes, dots and brackets: "+1 (555) 123-4567" → "+15551234567". */
export const normalizePhone = (input: string): string => input.replace(/[\s().-]/g, '');

export function validatePhone(input: string): Message | undefined {
  return E164.test(normalizePhone(input)) ? undefined : 'validation.phone';
}

export function validateCode(input: string): Message | undefined {
  return /^\d{6}$/.test(input.trim()) ? undefined : 'validation.code';
}
