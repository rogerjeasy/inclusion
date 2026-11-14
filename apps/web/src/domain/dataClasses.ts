// Data classes as types (ADR-04). Private data is `Phi<T>`; only these wrappers
// may cross layer boundaries, and only the egress gateway accepts `Public`/`Sealed`.
declare const brand: unique symbol;

/** Protected health information. Never leaves the device except via Sealed or DeidentifiedSummary. */
export type Phi<T> = T & { readonly [brand]: 'phi' };
/** Public data (trial text, bundle bytes). Safe to request or transmit. */
export type Public<T> = T & { readonly [brand]: 'public' };
/** Ciphertext produced by the Vault/brief builder. */
export type Sealed<T = Uint8Array> = T & { readonly [brand]: 'sealed' };
/** One line of the de-identified summary: `F{n} {name}={value}`. */
export interface SummaryLine {
  /** `F{n}`: what the judge cites. */
  readonly label: string;
  readonly factId: string;
  /** The value shown is UNKNOWN; citing this line makes a verdict UNKNOWN. */
  readonly unknown: boolean;
  readonly text: string;
}

/**
 * Output of the Deidentifier (`summarize` in engine/summary.ts, its only constructor); the only
 * patient-derived data a JudgeModel may see (with consent).
 */
export type DeidentifiedSummary = {
  readonly [brand]: 'deid';
  readonly text: string;
  readonly lines: readonly SummaryLine[];
};
