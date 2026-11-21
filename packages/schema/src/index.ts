// @inclusion/schema: the single source of truth for fact IDs, the predicate language and the
// compiled trial program (architecture §8.1, G8). Every engine (TypeScript, Kotlin, Swift)
// reads these JSON Schemas; nothing else may define its own copy.
import criteriaProgramSchema from '../schemas/criteria-program-1.schema.json' with { type: 'json' };
import factsSchema from '../schemas/facts-onc-1.schema.json' with { type: 'json' };
import predicatesSchema from '../schemas/predicates-1.schema.json' with { type: 'json' };
import triageProgramSchema from '../schemas/triage-program-1.schema.json' with { type: 'json' };

export const SCHEMA_VERSIONS = {
  facts: 'facts-onc-1',
  criteria: 'criteria-program-1',
  predicates: 'predicates-1',
  conformance: 'conformance-1',
  triage: 'triage-program-1',
} as const;

export { criteriaProgramSchema, factsSchema, predicatesSchema, triageProgramSchema };

/** Every fact ID in facts-onc-1, in summary-line order. */
export type FactId = keyof typeof factsSchema.properties;
