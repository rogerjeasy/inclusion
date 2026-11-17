// How strong a new password looks, for the meter on Create account. A hint only: the rules that
// decide are in application/session/validation.ts. Pure, so it is unit-tested.
import type { MessageKey } from '../../application';

export type Strength = 0 | 1 | 2 | 3 | 4;

/** 0 below the minimum length; then one point each for length 12+, mixed case, digits and symbols. */
export function passwordStrength(password: string, min: number): Strength {
  if (password.length < min) return 0;
  let score = 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9\s]/.test(password)) score += 1;
  return Math.min(score, 4) as Strength;
}

export const STRENGTH_LABEL: Record<Strength, MessageKey> = {
  0: 'signin.strength0',
  1: 'signin.strength1',
  2: 'signin.strength2',
  3: 'signin.strength3',
  4: 'signin.strength4',
};
