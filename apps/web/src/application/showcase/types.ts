/**
 * Public content for the home page: sample trials, a sample on-device screening and the privacy
 * ledger preview. Today it comes from sample data (src/infra/showcase); later the same port is
 * backed by the API. Nothing here is about a real person.
 */

export const CONDITIONS = ['lung', 'breast', 'colorectal', 'melanoma'] as const;
export type Condition = (typeof CONDITIONS)[number];

/** How a trial relates to the sample patient. Never "eligible" (invariant I7). */
export type MatchStatus = 'possible' | 'unknown' | 'later';

export interface SampleTrial {
  id: string;
  title: string;
  condition: Condition;
  phase: 1 | 2 | 3;
  city: string;
  /** Visits a month the study asks for (Burden Profile). */
  visitsPerMonth: number;
  status: MatchStatus;
  /** For "unknown": how many facts would settle it. */
  factsAway?: number;
  /** For "later": the date from which the patient may qualify (ISO 8601). */
  opensOn?: string;
}

export type ShowcaseCriterion = 'met' | 'unknown';

export interface SampleCriterion {
  id: string;
  text: string;
  result: ShowcaseCriterion;
}

export type LedgerKind = 'bundle' | 'screening' | 'brief';

export interface ShowcaseLedgerEntry {
  id: string;
  kind: LedgerKind;
  /** Bytes that left the device. */
  bytesSent: number;
  /** Bytes that arrived (public trial data only). */
  bytesReceived: number;
  at: string;
}

export type StatId = 'healthData' | 'languages' | 'platforms' | 'demo';

export interface Stat {
  id: StatId;
  value: number;
}

export interface Showcase {
  stats: readonly Stat[];
  trials: readonly SampleTrial[];
  screening: { trialTitle: string; criteria: readonly SampleCriterion[] };
  ledger: readonly ShowcaseLedgerEntry[];
}

/** Where home-page content comes from. Implemented in src/infra (sample data now, API later). */
export interface ShowcasePort {
  load(): Promise<Showcase>;
}
