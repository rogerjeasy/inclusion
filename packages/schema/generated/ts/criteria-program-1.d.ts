/* generated: do not edit */

/**
 * Compiled trial criteria: hard predicates, soft questions, burden items, plain text, review metadata. Placeholder: fill from architecture §8.2.
 */
export interface CriteriaProgram1 {
  schemaVersion: "criteria-program-1";
  trialId: string;
  hard: Predicate[];
  soft: {
    [k: string]: unknown;
  }[];
  burden?: {
    [k: string]: unknown;
  }[];
  review?: {
    [k: string]: unknown;
  };
}
export interface Predicate {
  op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "within_days" | "and" | "or" | "not";
  fact?: string;
  value?: unknown;
  args?: Predicate[];
  [k: string]: unknown;
}
