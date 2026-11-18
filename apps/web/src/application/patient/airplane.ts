// The Airplane Challenge (PRV-04): proof, not promise. The person switches the network off, the
// app confirms it really is offline (the browser's own flag and a content-free probe through the
// egress module), runs the whole screening, and then shows from the privacy ledger what happened
// meanwhile: checks on this device, and how many requests carried their data (zero).
import type { LedgerEntry } from './ports';

export type AirplaneOutcome =
  /** The network still answers: switch airplane mode on first. */
  | { readonly kind: 'ONLINE' }
  /** Nothing to screen yet. */
  | { readonly kind: 'NO_TRIALS' }
  | { readonly kind: 'NO_FACTS' }
  | { readonly kind: 'DONE'; readonly proof: AirplaneProof };

export interface AirplaneProof {
  readonly trials: number;
  /** On-device model calls during the screening. */
  readonly onDevice: number;
  /** Requests that carried anything derived from the patient. */
  readonly patientData: number;
  /** Requests the app tried to send over the network meanwhile (all failed: offline). */
  readonly network: number;
}

const ON_DEVICE_HOST = 'this device';

/** What the ledger recorded between the start and the end of the challenge. */
export function airplaneProof(
  before: readonly LedgerEntry[],
  after: readonly LedgerEntry[],
  trials: number,
): AirplaneProof {
  const seen = new Set(before.map((e) => e.id));
  const during = after.filter((e) => !seen.has(e.id));
  return {
    trials,
    onDevice: during.filter((e) => e.purpose === 'MODEL_ON_DEVICE').length,
    patientData: during.filter((e) => e.carriesPatientData).length,
    network: during.filter((e) => e.host !== ON_DEVICE_HOST && e.host !== 'Chrome (model download)')
      .length,
  };
}
