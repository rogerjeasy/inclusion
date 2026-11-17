/**
 * Public content for the public site: real recruiting trials from the published trial list,
 * screened on the operator's machine for one synthetic patient with the app's own engine, plus
 * the real sizes of what a check moves. Built by eval/scripts/build-showcase.ts and served at
 * /bundles/oncology-us.showcase.json. Nothing here is about a real person.
 */
import type { Group, Phase } from '../../domain';

/** Cancer types the trial list covers, from each trial's scope tags. */
export const CONDITIONS = ['breast', 'lung'] as const;
export type Condition = (typeof CONDITIONS)[number];

export const SHOWCASE_VERSION = 1;
/** Where the hosted showcase is served (next to the trial bundle). */
export const SHOWCASE_PATH = '/bundles/oncology-us.showcase.json';

/** How a trial relates to the synthetic patient. Never "eligible" (invariant I7). */
export type MatchStatus = 'possible' | 'unknown' | 'later';

export interface ShowcaseTrial {
  /** NCT ID from ClinicalTrials.gov. */
  readonly id: string;
  /** The registry title. */
  readonly title: string;
  readonly condition: Condition;
  readonly phase: readonly Phase[];
  /** Nearest site, as "City, ST" (null when the trial lists no site). */
  readonly city: string | null;
  /** Distance from the synthetic patient's home to the nearest site. */
  readonly distanceKm: number | null;
  readonly status: MatchStatus;
  /** For "unknown": key and other criteria still open. */
  readonly openQuestions?: number;
  /** For "later": the date from which the patient may qualify (ISO 8601). */
  readonly opensOn?: string;
}

export type ShowcaseCriterion = 'met' | 'unknown';

export interface SampleCriterion {
  readonly id: string;
  /** The trial's own words (registry text). */
  readonly text: string;
  readonly result: ShowcaseCriterion;
}

export type LedgerKind = 'bundle' | 'screening' | 'brief';

export interface ShowcaseLedgerEntry {
  readonly id: string;
  readonly kind: LedgerKind;
  /** Bytes that left the device. */
  readonly bytesSent: number;
  /** Bytes that arrived (public trial data only). */
  readonly bytesReceived: number;
  readonly at: string;
}

export type StatId = 'healthData' | 'trials' | 'languages' | 'platforms';

export interface Stat {
  readonly id: StatId;
  readonly value: number;
}

export interface Showcase {
  readonly v: typeof SHOWCASE_VERSION;
  readonly builtAt: string;
  /** The published trial list the showcase was screened against. */
  readonly bundle: { readonly version: number; readonly trials: number; readonly builtAt: string };
  /** The synthetic patient (first name only, always shown as synthetic). */
  readonly patient: {
    readonly id: string;
    readonly name: string;
    readonly facts: number;
    readonly groups: Readonly<Record<Group, number>>;
  };
  readonly stats: readonly Stat[];
  readonly trials: readonly ShowcaseTrial[];
  /** One trial checked criterion by criterion. */
  readonly screening: {
    readonly nctId: string;
    readonly trialTitle: string;
    readonly group: Group;
    readonly criteria: readonly SampleCriterion[];
  } | null;
  /** A sentence from the synthetic patient's record, and the met rule (its text) that read it. */
  readonly evidence: {
    readonly quote: string;
    readonly fact: string;
    readonly criterion: string;
  } | null;
  /**
   * The care team's first question, as in the brief: the unknown fact that would settle the most
   * trials, or (when none settles one) the fact open in the most trials (`openIn`).
   */
  readonly topFact: {
    readonly fact: string;
    readonly settles: number;
    readonly openIn?: number;
  } | null;
  readonly ledger: readonly ShowcaseLedgerEntry[];
  /** Trials in the whole list per phase, in PHASE_ORDER. */
  readonly phases: readonly number[];
}

/** Where public-site content comes from. Implemented in src/infra (the hosted showcase). */
export interface ShowcasePort {
  load(): Promise<Showcase>;
}
