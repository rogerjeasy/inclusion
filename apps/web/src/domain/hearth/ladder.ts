// Hearth privacy ladder (PRV-14, GRAND-PRIZE-STRATEGY §4.5): where the soft-criteria judge runs.
// One deterministic choice per judge call, highest rung first:
//   1. this device (Firebase AI Logic ONLY_ON_DEVICE)
//   2. a trusted family device in the patient's circle (end-to-end encrypted, never a cloud model)
//   3. the de-identified cloud backup (opt-in PREFER_ON_DEVICE)
//   4. rules only (soft questions stay Unknown)
// The model never decides anything here: this is routing as tested code (architecture §10.1).

export type JudgeRung = 'THIS_DEVICE' | 'FAMILY_DEVICE' | 'CLOUD' | 'RULES_ONLY';

/** The ladder, top to bottom (what the Privacy Dial shows). */
export const LADDER: readonly JudgeRung[] = ['THIS_DEVICE', 'FAMILY_DEVICE', 'CLOUD', 'RULES_ONLY'];

/** Why a higher rung was passed over. */
export type SkipReason =
  /** This device has no ready on-device model. */
  | 'NO_MODEL'
  /** The patient turned the family rung off. */
  | 'FAMILY_OFF'
  /** No member of the circle advertises a ready model right now. */
  | 'NO_FAMILY_HOST'
  /** The patient has not opted in to the de-identified cloud backup. */
  | 'NO_CONSENT'
  /** Remote Config (or a demo) switched the cloud backup off; it can only narrow. */
  | 'CLOUD_OFF';

export interface LadderInput {
  /** This device's on-device model is available now. */
  readonly deviceReady: boolean;
  /** The patient allows the family rung (on by default once a host is paired). */
  readonly familyAllowed: boolean;
  /** A circle member advertises a ready model and was seen recently. */
  readonly familyHostReady: boolean;
  /** The Privacy Dial's cloud backup, with the patient's explicit consent. */
  readonly cloudConsent: boolean;
  /** The kill switch (Remote Config, cost control, demo): can only narrow. */
  readonly cloudAllowed: boolean;
}

export interface LadderChoice {
  readonly rung: JudgeRung;
  /** The rungs above the chosen one, each with why it was not used. */
  readonly skipped: readonly { readonly rung: JudgeRung; readonly reason: SkipReason }[];
}

/** Picks the highest rung available. Pure; conformance-checked on every platform. */
export function chooseRung(input: LadderInput): LadderChoice {
  const skipped: { rung: JudgeRung; reason: SkipReason }[] = [];
  if (input.deviceReady) return { rung: 'THIS_DEVICE', skipped };
  skipped.push({ rung: 'THIS_DEVICE', reason: 'NO_MODEL' });
  if (input.familyAllowed && input.familyHostReady) return { rung: 'FAMILY_DEVICE', skipped };
  skipped.push({
    rung: 'FAMILY_DEVICE',
    reason: input.familyAllowed ? 'NO_FAMILY_HOST' : 'FAMILY_OFF',
  });
  if (input.cloudConsent && input.cloudAllowed) return { rung: 'CLOUD', skipped };
  skipped.push({ rung: 'CLOUD', reason: input.cloudConsent ? 'CLOUD_OFF' : 'NO_CONSENT' });
  return { rung: 'RULES_ONLY', skipped };
}

/** Whether a rung can send anything to a cloud model (only the opt-in backup can). */
export const reachesCloudModel = (rung: JudgeRung): boolean => rung === 'CLOUD';
