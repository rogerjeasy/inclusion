/* generated from packages/schema/schemas: do not edit */

/**
 * A criterion the engine evaluates: metadata plus one predicates-1 predicate (leaf or composite) inlined.
 */
export type HardCriterion = CriterionMeta &
  Predicates_1Predicate & {
    id?: unknown;
    kind?: unknown;
    key?: unknown;
    span?: unknown;
    op?: unknown;
    fact?: unknown;
    value?: unknown;
    args?: unknown;
    /**
     * The study re-measures this at screening (recent labs). Always key: false (gate G1).
     */
    rescreened?: boolean;
  };
export type CriterionId = string;
/**
 * A verbatim substring of the normalized registry text (gate G3).
 */
export type Span = string;
export type Predicates_1Predicate =
  | Predicates_1Eq
  | Predicates_1Membership
  | Predicates_1Compare
  | Predicates_1Between
  | Predicates_1Presence
  | Predicates_1Elapsed
  | Predicates_1WithinMonths
  | Predicates_1Composite;
export type Predicates_1FactId = string;
export type Predicates_1Scalar = string | number | boolean;
/**
 * A time window: exactly one of days or months. Months are calendar months (the day is clamped to the end of a shorter month).
 */
export type Predicates_1Window =
  | {
      days: number;
    }
  | {
      months: number;
    };
/**
 * A predicate with no extra fields (used for children of all/any).
 */
export type Predicates_1StrictPredicate =
  | Predicates_1Eq
  | Predicates_1Membership
  | Predicates_1Compare
  | Predicates_1Between
  | Predicates_1Presence
  | Predicates_1Elapsed
  | Predicates_1WithinMonths
  | Predicates_1Composite;
export type SoftQuestion = CriterionMeta & {
  id?: unknown;
  kind?: unknown;
  key?: unknown;
  span?: unknown;
  /**
   * What the judge answers. Capped at 300 characters (invariant I10).
   */
  question: string;
  /**
   * The same question for the patient and the Oncologist Brief.
   */
  plainQuestion: string;
  /**
   * The facts-onc-1 IDs the judge may cite for this question.
   *
   * @minItems 1
   * @maxItems 8
   */
  facts:
    | [string]
    | [string, string]
    | [string, string, string]
    | [string, string, string, string]
    | [string, string, string, string, string]
    | [string, string, string, string, string, string]
    | [string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string];
  /**
   * Hash of the normalized question, so identical questions across trials are judged once.
   */
  qhash: string;
};

/**
 * criteria-program-1: one compiled trial (architecture §8.2). Hard criteria are predicates the engine evaluates on the device; soft questions are what the on-device judge answers. Every criterion, question and burden item carries a verbatim `span` of the registry text (gate G3). Sponsor and funding fields are deliberately absent, so they cannot reach the engine or the ranking (invariant I8); additionalProperties is false everywhere to enforce it.
 */
export interface CriteriaProgram1 {
  nctId: string;
  schemaVersion: "facts-onc-1";
  programVersion: "criteria-program-1";
  compilerVersion: string;
  sourceHash: string;
  /**
   * Cancers this trial enrols, in facts-onc-1 `primary_cancer` terms.
   *
   * @minItems 1
   */
  scope: ["BREAST" | "NSCLC", ...("BREAST" | "NSCLC")[]];
  /**
   * @minItems 1
   */
  phase: [
    "EARLY_PHASE1" | "PHASE1" | "PHASE2" | "PHASE3" | "PHASE4" | "NA",
    ...("EARLY_PHASE1" | "PHASE1" | "PHASE2" | "PHASE3" | "PHASE4" | "NA")[]
  ];
  /**
   * Registry start date, YYYY-MM or YYYY-MM-DD.
   */
  startDate?: string;
  lastUpdated?: string;
  title: string;
  /**
   * Grade 6–8 summary for the trial card (TRI-03). Never says "eligible" (gate G5).
   */
  plainSummary: string;
  /**
   * @maxItems 2000
   */
  sites: Site[];
  /**
   * @maxItems 200
   */
  hard: HardCriterion[];
  /**
   * @maxItems 100
   */
  soft: SoftQuestion[];
  /**
   * @maxItems 20
   */
  burden:
    | []
    | [BurdenItem]
    | [BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem]
    | [BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem, BurdenItem]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ]
    | [
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem,
        BurdenItem
      ];
  /**
   * Amendment Watch (TRI-06): how this program differs from the last published version of the same trial. Computed deterministically by buildBundle.
   */
  diff?: {
    fromVersion: number;
    changed: CriterionId[];
    /**
     * Registry lastUpdated of the new version.
     */
    changedOn?: string;
    /**
     * @maxItems 200
     */
    changes?: {
      criterionId: CriterionId;
      kind: "ADDED" | "REMOVED" | "CHANGED";
      rule?: "HARD" | "SOFT";
      /**
       * A verbatim substring of the normalized registry text (gate G3).
       */
      before?: string;
      /**
       * A verbatim substring of the normalized registry text (gate G3).
       */
      after?: string;
    }[];
    /**
     * Recruiting sites added or reopened since the previous version.
     */
    sitesChanged?: number;
  };
  review: {
    status: "AUTO_ACCEPTED" | "REVIEWED" | "NEEDS_REVIEW" | "REJECTED";
    doubleCompileAgreement?: number;
    reviewedAt?: string;
  };
  /**
   * Trial families (TRI-08): near-duplicate trials grouped deterministically by buildBundle (same intervention class and condition). Absent for a trial with no siblings.
   */
  family?: {
    id: string;
    /**
     * Plain label, e.g. the shared drug class.
     */
    label?: string;
    size: number;
  };
}
export interface Site {
  facility: string;
  city: string;
  state?: string;
  zip?: string;
  country: string;
  lat: number;
  lon: number;
  status:
    | "RECRUITING"
    | "NOT_YET_RECRUITING"
    | "ACTIVE_NOT_RECRUITING"
    | "ENROLLING_BY_INVITATION"
    | "COMPLETED"
    | "SUSPENDED"
    | "TERMINATED"
    | "WITHDRAWN";
  contact?: {
    name?: string;
    phone?: string;
    email?: string;
  };
}
export interface CriterionMeta {
  id: CriterionId;
  kind: "INCLUSION" | "EXCLUSION";
  /**
   * Whether an unknown on this criterion sends the trial to Needs a conversation. Default true.
   */
  key?: boolean;
  span: Span;
}
/**
 * The fact equals the value.
 */
export interface Predicates_1Eq {
  op: "eq";
  fact: Predicates_1FactId;
  value: Predicates_1Scalar;
}
/**
 * `in`: the fact is one of the values. `notIn`: the fact is none of them.
 */
export interface Predicates_1Membership {
  op: "in" | "notIn";
  fact: Predicates_1FactId;
  /**
   * @minItems 1
   */
  value: [Predicates_1Scalar, ...Predicates_1Scalar[]];
}
/**
 * Numeric comparison in the fact's schema unit.
 */
export interface Predicates_1Compare {
  op: "gte" | "lte";
  fact: Predicates_1FactId;
  value: number;
}
/**
 * min <= fact <= max, inclusive, in the fact's schema unit.
 */
export interface Predicates_1Between {
  op: "between";
  fact: Predicates_1FactId;
  value: {
    min: number;
    max: number;
  };
}
/**
 * Over a set fact (conditions, therapy classes, metastatic sites). `exists`: at least one listed member is present. `absent`: none is present, which is only TRUE when the list is confirmed complete.
 */
export interface Predicates_1Presence {
  op: "exists" | "absent";
  fact: Predicates_1FactId;
  /**
   * @minItems 1
   */
  value: [string, ...string[]];
}
/**
 * Time since a date fact. `elapsedAtLeast`: now >= date + window. `elapsedAtMost`: now <= date + window.
 */
export interface Predicates_1Elapsed {
  op: "elapsedAtLeast" | "elapsedAtMost";
  fact: Predicates_1FactId;
  value: Predicates_1Window;
}
/**
 * The dated event happened within the last N calendar months (same as elapsedAtMost {months: N}).
 */
export interface Predicates_1WithinMonths {
  op: "withinMonths";
  fact: Predicates_1FactId;
  value: number;
}
/**
 * Kleene composition of child predicates.
 */
export interface Predicates_1Composite {
  op: "all" | "any";
  /**
   * @minItems 1
   * @maxItems 16
   */
  args:
    | [Predicates_1StrictPredicate]
    | [Predicates_1StrictPredicate, Predicates_1StrictPredicate]
    | [Predicates_1StrictPredicate, Predicates_1StrictPredicate, Predicates_1StrictPredicate]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ]
    | [
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate,
        Predicates_1StrictPredicate
      ];
}
/**
 * TRI-04 Burden Profile. Only what the registry states; anything missing is not listed.
 */
export interface BurdenItem {
  item:
    | "VISIT_FREQUENCY"
    | "NEW_BIOPSY"
    | "PLACEBO"
    | "RANDOMIZED"
    | "DURATION"
    | "TRAVEL_SUPPORT"
    | "OVERNIGHT_STAY"
    | "INFUSIONS";
  /**
   * VISIT_FREQUENCY: EVERY_<N>_WEEKS | WEEKLY | MONTHLY. NEW_BIOPSY: REQUIRED | OPTIONAL | NOT_REQUIRED. PLACEBO/RANDOMIZED/TRAVEL_SUPPORT/OVERNIGHT_STAY/INFUSIONS: YES | NO, RANDOMIZED may be RATIO_<a>_<b>. DURATION: UNTIL_PROGRESSION | <N>_MONTHS.
   */
  value: string;
  span: Span;
}
