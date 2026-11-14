// Maps auth failures to catalog messages (text lives in i18n/catalogs, "errors.*").
import type { Message } from '../i18n';
import { AuthError } from './types';

export function authErrorMessage(error: unknown): Message {
  // A compile error here means an AuthErrorCode has no "errors.*" entry in the English catalog.
  const key: Message = `errors.${error instanceof AuthError ? error.code : 'unknown'}`;
  return key;
}
