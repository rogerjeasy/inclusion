// Engine types. They mirror packages/schema (criteria-program-1, predicates-1, facts-onc-1)
// and are mirrored in turn by the Kotlin and Swift engines; the conformance vectors keep all
// three identical (ADR-02).
import type { IsoDate, Window } from './dates';

// ---------- Facts (facts-onc-1) ----------

export type Scalar = string | number | boolean;

/**
 * One confirmed fact. Only CONFIRMED facts reach the engine (architecture §6.3); a fact that is
 * not known is simply absent. `observedAt` is required for facts with `maxAgeMonths`.
 */
export interface FactInput {
  readonly value: Scalar | readonly string[];
  readonly observedAt?: IsoDate;
  /** Set facts: the patient confirmed the list is complete. */
  readonly complete?: boolean;
  /** One of the fact's closed-list qualifiers, shown in the de-identified summary. */
  readonly qualifier?: string;
}

export type Facts = Readonly<Record<string, FactInput>>;

// ---------- Predicates (predicates-1) ----------

type Leaf<Op extends string, V> = { readonly op: Op; readonly fact: string; readonly value: V };

export type CompositePredicate =
  | { readonly op: 'all'; readonly args: readonly Predicate[] }
  | { readonly op: 'any'; readonly args: readonly Predicate[] };

export type Predicate =
  | Leaf<'eq', Scalar>
  | Leaf<'in', readonly Scalar[]>
  | Leaf<'notIn', readonly Scalar[]>
  | Leaf<'gte', number>
  | Leaf<'lte', number>
  | Leaf<'between', { readonly min: number; readonly max: number }>
  | Leaf<'exists', readonly string[]>
  | Leaf<'absent', readonly string[]>
  | Leaf<'elapsedAtLeast', Window>
  | Leaf<'elapsedAtMost', Window>
  | Leaf<'withinMonths', number>
  | CompositePredicate;

export function isComposite(p: Predicate): p is CompositePredicate {
  return p.op === 'all' || p.op === 'any';
}

export type LeafPredicate = Exclude<Predicate, CompositePredicate>;

// ---------- Criteria program (criteria-program-1) ----------

export type CriterionKind = 'INCLUSION' | 'EXCLUSION';

interface CriterionMeta {
  readonly id: string;
  readonly kind: CriterionKind;
  /** Default true. */
  readonly key?: boolean;
  readonly span: string;
}

export type HardCriterion = CriterionMeta & Predicate & { readonly rescreened?: boolean };

export interface SoftQuestion extends CriterionMeta {
  readonly question: string;
  readonly plainQuestion: string;
  readonly facts: readonly string[];
  readonly qhash: string;
}

export type SiteStatus =
  | 'RECRUITING'
  | 'NOT_YET_RECRUITING'
  | 'ACTIVE_NOT_RECRUITING'
  | 'ENROLLING_BY_INVITATION'
  | 'COMPLETED'
  | 'SUSPENDED'
  | 'TERMINATED'
  | 'WITHDRAWN';

export interface Site {
  readonly facility: string;
  readonly city: string;
  readonly state?: string;
  readonly zip?: string;
  readonly country: string;
  readonly lat: number;
  readonly lon: number;
  readonly status: SiteStatus;
  readonly contact?: { readonly name?: string; readonly phone?: string; readonly email?: string };
}

export type Phase = 'EARLY_PHASE1' | 'PHASE1' | 'PHASE2' | 'PHASE3' | 'PHASE4' | 'NA';

export interface BurdenItem {
  readonly item: string;
  readonly value: string;
  readonly span: string;
}

/** One rule that changed between two published versions of a trial (Amendment Watch, TRI-06). */
export interface RuleChange {
  readonly criterionId: string;
  readonly kind: 'ADDED' | 'REMOVED' | 'CHANGED';
  readonly rule?: 'HARD' | 'SOFT';
  /** Registry wording before the amendment (absent for ADDED). */
  readonly before?: string;
  /** Registry wording after the amendment (absent for REMOVED). */
  readonly after?: string;
}

/** How a program differs from the previous published version of the same trial. */
export interface ProgramDiff {
  readonly fromVersion: number;
  readonly changed: readonly string[];
  readonly changedOn?: IsoDate;
  readonly changes?: readonly RuleChange[];
  readonly sitesChanged?: number;
}

/** Near-duplicate trials grouped by buildBundle (TRI-08). */
export interface TrialFamily {
  readonly id: string;
  readonly label?: string;
  readonly size: number;
}

/** A compiled trial. There is no sponsor or funding field, so neither can reach the engine (I8). */
export interface CriteriaProgram {
  readonly nctId: string;
  readonly schemaVersion: 'facts-onc-1';
  readonly programVersion: 'criteria-program-1';
  readonly compilerVersion: string;
  readonly sourceHash: string;
  readonly scope: readonly string[];
  readonly phase: readonly Phase[];
  readonly startDate?: string;
  readonly lastUpdated?: IsoDate;
  readonly title: string;
  readonly plainSummary: string;
  readonly sites: readonly Site[];
  readonly hard: readonly HardCriterion[];
  readonly soft: readonly SoftQuestion[];
  readonly burden: readonly BurdenItem[];
  readonly diff?: ProgramDiff;
  readonly family?: TrialFamily;
  readonly review: { readonly status: string; readonly doubleCompileAgreement?: number };
}

// ---------- Inputs ----------

export type Verdict = 'APPLIES' | 'DOES_NOT_APPLY' | 'UNKNOWN';

/** Cached soft verdicts, keyed by `qhash`. */
export type Verdicts = Readonly<Record<string, Verdict>>;

/** Where the patient is willing to travel. Coordinates come from the bundled ZIP table (G9). */
export interface LocationProfile {
  readonly lat: number;
  readonly lon: number;
  readonly radiusKm: number;
}

export interface EngineConfig {
  /** How many trials go to the soft-question judge per round (Remote Config `shortlist_size`). */
  readonly shortlistSize: number;
}

export const DEFAULT_CONFIG: EngineConfig = { shortlistSize: 30 };

export interface ScreenInput {
  readonly facts: Facts;
  readonly trials: readonly CriteriaProgram[];
  /** null when the patient has not given a location: no distance filter or distance ranking. */
  readonly profile: LocationProfile | null;
  readonly verdicts: Verdicts;
  readonly now: IsoDate;
  readonly config?: Partial<EngineConfig>;
}

// ---------- Outputs ----------

export type Truth = 'TRUE' | 'FALSE' | 'UNKNOWN';

export type Outcome = 'PASS' | 'FAIL' | 'OPEN';

export type Group = 'POSSIBLE_MATCH' | 'NEEDS_CONVERSATION' | 'NOT_A_MATCH';

/** Why a criterion is unknown. Drives the Evidence Trail and the questions for the care team. */
export type UnknownReason =
  | 'FACT_MISSING'
  | 'FACT_STALE'
  | 'FACT_UNDATED'
  | 'LIST_INCOMPLETE'
  | 'FACT_INVALID'
  | 'PREDICATE_INVALID'
  | 'NOT_JUDGED'
  | 'JUDGED_UNKNOWN';

export interface CriterionResult {
  readonly id: string;
  readonly source: 'HARD' | 'SOFT';
  readonly kind: CriterionKind;
  readonly key: boolean;
  readonly rescreened: boolean;
  readonly truth: Truth;
  readonly outcome: Outcome;
  /** Facts the criterion reads, for the Evidence Trail (MAT-05). */
  readonly facts: readonly string[];
  /** Facts whose absence, age or incompleteness made it unknown. */
  readonly unknownFacts: readonly string[];
  readonly unknownReasons: readonly UnknownReason[];
  readonly span: string;
  /** Soft questions only. */
  readonly qhash?: string;
}

export interface TrialResult {
  readonly nctId: string;
  readonly group: Group;
  readonly criteria: readonly CriterionResult[];
  /** IDs of FAIL criteria: the stated reasons for Not a match. */
  readonly reasons: readonly string[];
  /** IDs of OPEN key criteria. */
  readonly openKey: readonly string[];
  /** IDs of OPEN criteria that are not key. */
  readonly openOther: readonly string[];
  /** Distance to the nearest recruiting site within the radius, km (2 decimals); null without a location. */
  readonly distanceKm: number | null;
  readonly sitesInRadius: number;
  /** Index into the program's `sites` of the nearest recruiting site in range. */
  readonly nearestSite: number | null;
  /** Some soft questions have never been judged: "Not yet checked closely" (G10). */
  readonly notYetChecked: boolean;
}

export type ExclusionReason = 'NO_RECRUITING_SITE' | 'OUT_OF_AREA' | 'OUT_OF_SCOPE';

export interface ExcludedTrial {
  readonly nctId: string;
  readonly reason: ExclusionReason;
}

export interface ScreeningResults {
  /** Possible match and Needs a conversation in ranked order, then Not a match by NCT ID. */
  readonly trials: readonly TrialResult[];
  /** NCT IDs of Possible match and Needs a conversation, in ranked order. */
  readonly ranking: readonly string[];
  /** Trials removed before evaluation (location, recruiting status, cancer type). */
  readonly excluded: readonly ExcludedTrial[];
  /** The next trials to send to the judge: top of the ranking with unjudged soft questions. */
  readonly shortlist: readonly string[];
}
