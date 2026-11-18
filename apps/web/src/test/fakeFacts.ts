// Fact-store fixtures for UI tests: confirmed or extracted facts with a source, as the forge makes.
import type { FactStore, ForgedFact } from '../application';

export function fact(
  id: string,
  value: ForgedFact['value'],
  extra: Partial<ForgedFact> = {},
): ForgedFact {
  return {
    id,
    value,
    method: 'PATIENT',
    status: 'CONFIRMED',
    source: { document: 'MANUAL', date: '2026-11-01' },
    updatedAt: '2026-11-01T10:00:00.000Z',
    ...extra,
  };
}

/** A synthetic breast-cancer patient: every fake trial's rules can be settled from these. */
export const BREAST_FACTS: FactStore = {
  primary_cancer: fact('primary_cancer', 'BREAST'),
  ecog: fact('ecog', 1, { observedAt: '2026-11-01' }),
};

export const store = (...facts: ForgedFact[]): FactStore =>
  Object.fromEntries(facts.map((f) => [f.id, f]));
