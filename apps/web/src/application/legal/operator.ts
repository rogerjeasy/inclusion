// Who runs Inclusion, shown on the privacy policy (/privacy-policy) and the terms of use (/terms).
// This is the single place for the operator's details.
//
// OWNER: replace every `null` below before launch. While any field is `null`, both pages show a
// "draft" notice and "Not filled in yet" in place of the missing detail.

export interface LegalOperator {
  /** The legal entity that runs the service, e.g. "Example Health GmbH". */
  readonly name: string | null;
  /** Its postal address, on one line. */
  readonly address: string | null;
  /** Where people write about privacy, data deletion and the terms. */
  readonly email: string | null;
  /** The law that governs the terms, e.g. "the laws of Switzerland". */
  readonly governingLaw: string | null;
}

export const LEGAL_OPERATOR: LegalOperator = {
  name: null,
  address: null,
  email: null,
  governingLaw: null,
};

/** The date both pages were last changed (ISO 8601). Update it with every change to their copy. */
export const LEGAL_UPDATED = '2026-11-24';

/** True while any operator detail still has to be filled in. */
export function operatorIncomplete(operator: LegalOperator = LEGAL_OPERATOR): boolean {
  return Object.values(operator).some((v) => v === null || v.trim() === '');
}
