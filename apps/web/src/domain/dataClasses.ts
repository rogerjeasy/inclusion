// Data classes as types (ADR-04). Private data is `Phi<T>`; only these wrappers
// may cross layer boundaries, and only the egress gateway accepts `Public`/`Sealed`.
declare const brand: unique symbol;

/** Protected health information. Never leaves the device except via Sealed or DeidentifiedSummary. */
export type Phi<T> = T & { readonly [brand]: 'phi' };
/** Public data (trial text, bundle bytes). Safe to request or transmit. */
export type Public<T> = T & { readonly [brand]: 'public' };
/** Ciphertext produced by the Vault/brief builder. */
export type Sealed<T = Uint8Array> = T & { readonly [brand]: 'sealed' };
/** Output of the Deidentifier; the only patient-derived data a JudgeModel may see (with consent). */
export type DeidentifiedSummary = { readonly [brand]: 'deid'; readonly text: string };
