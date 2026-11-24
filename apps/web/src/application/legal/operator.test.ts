import { describe, expect, it } from 'vitest';
import { LEGAL_UPDATED, operatorIncomplete } from './operator';

describe('legal operator details', () => {
  const full = {
    name: 'Example Health GmbH',
    address: '1 Example Street, 8000 Zurich, Switzerland',
    email: 'privacy@example.org',
    governingLaw: 'the laws of Switzerland',
  };

  it('is complete only when every detail is filled in', () => {
    expect(operatorIncomplete(full)).toBe(false);
    expect(operatorIncomplete({ ...full, email: null })).toBe(true);
    expect(operatorIncomplete({ ...full, address: '  ' })).toBe(true);
  });

  it('has a valid last-updated date', () => {
    expect(new Date(LEGAL_UPDATED).toISOString().slice(0, 10)).toBe(LEGAL_UPDATED);
  });
});
