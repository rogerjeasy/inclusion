/* generated from packages/schema/schemas: do not edit */

/**
 * predicates-1: the predicate language over facts-onc-1, with three-valued (Kleene) semantics (architecture §9.1). A predicate evaluates to TRUE, FALSE or UNKNOWN. An unknown, stale or mistyped fact makes a leaf UNKNOWN, never FALSE; `absent` over a list the patient has not confirmed as complete is UNKNOWN, never TRUE. `all` is FALSE if any child is FALSE, else UNKNOWN if any child is UNKNOWN, else TRUE; `any` is the dual.
 */
export type Predicates1 = Eq | Membership | Compare | Between | Presence | Elapsed | WithinMonths | Composite;
export type FactId = string;
export type Scalar = string | number | boolean;
/**
 * A time window: exactly one of days or months. Months are calendar months (the day is clamped to the end of a shorter month).
 */
export type Window =
  | {
      days: number;
    }
  | {
      months: number;
    };
/**
 * A predicate with no extra fields (used for children of all/any).
 */
export type StrictPredicate = Eq | Membership | Compare | Between | Presence | Elapsed | WithinMonths | Composite;

/**
 * The fact equals the value.
 */
export interface Eq {
  op: "eq";
  fact: FactId;
  value: Scalar;
}
/**
 * `in`: the fact is one of the values. `notIn`: the fact is none of them.
 */
export interface Membership {
  op: "in" | "notIn";
  fact: FactId;
  /**
   * @minItems 1
   */
  value: [Scalar, ...Scalar[]];
}
/**
 * Numeric comparison in the fact's schema unit.
 */
export interface Compare {
  op: "gte" | "lte";
  fact: FactId;
  value: number;
}
/**
 * min <= fact <= max, inclusive, in the fact's schema unit.
 */
export interface Between {
  op: "between";
  fact: FactId;
  value: {
    min: number;
    max: number;
  };
}
/**
 * Over a set fact (conditions, therapy classes, metastatic sites). `exists`: at least one listed member is present. `absent`: none is present, which is only TRUE when the list is confirmed complete.
 */
export interface Presence {
  op: "exists" | "absent";
  fact: FactId;
  /**
   * @minItems 1
   */
  value: [string, ...string[]];
}
/**
 * Time since a date fact. `elapsedAtLeast`: now >= date + window. `elapsedAtMost`: now <= date + window.
 */
export interface Elapsed {
  op: "elapsedAtLeast" | "elapsedAtMost";
  fact: FactId;
  value: Window;
}
/**
 * The dated event happened within the last N calendar months (same as elapsedAtMost {months: N}).
 */
export interface WithinMonths {
  op: "withinMonths";
  fact: FactId;
  value: number;
}
/**
 * Kleene composition of child predicates.
 */
export interface Composite {
  op: "all" | "any";
  /**
   * @minItems 1
   * @maxItems 16
   */
  args:
    | [StrictPredicate]
    | [StrictPredicate, StrictPredicate]
    | [StrictPredicate, StrictPredicate, StrictPredicate]
    | [StrictPredicate, StrictPredicate, StrictPredicate, StrictPredicate]
    | [StrictPredicate, StrictPredicate, StrictPredicate, StrictPredicate, StrictPredicate]
    | [StrictPredicate, StrictPredicate, StrictPredicate, StrictPredicate, StrictPredicate, StrictPredicate]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ]
    | [
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate,
        StrictPredicate
      ];
}
