// Client-side credential checks, shown before any network call. Firebase validates again.

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CredentialErrors {
  email?: string | undefined;
  password?: string | undefined;
}

export function validateCredentials(
  email: string,
  password: string,
  mode: 'sign-in' | 'create',
): CredentialErrors {
  const errors: CredentialErrors = {};
  if (!EMAIL.test(email.trim()))
    errors.email = 'Enter a valid email address, like name@example.com.';
  if (password.length === 0) errors.password = 'Enter your password.';
  else if (mode === 'create' && password.length < MIN_PASSWORD_LENGTH)
    errors.password = `Use a password with at least ${MIN_PASSWORD_LENGTH} characters.`;
  return errors;
}

export const hasErrors = (errors: CredentialErrors): boolean => Object.keys(errors).length > 0;
