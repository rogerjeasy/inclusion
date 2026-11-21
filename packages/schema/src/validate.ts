// JSON Schema validation for the shared schemas (gate G1 and conformance fixtures).
// Node and Functions only: browsers never validate the bundle with Ajv (it is checked by hash).
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import {
  criteriaProgramSchema,
  factsSchema,
  predicatesSchema,
  triageProgramSchema,
} from './index.ts';

// ajv-formats ships CommonJS; its default export arrives wrapped under some ESM loaders.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ??
  addFormatsModule) as unknown as (ajv: Ajv2020) => Ajv2020;

function createAjv(): Ajv2020 {
  const ajv = new Ajv2020({
    allErrors: true,
    strict: true,
    strictRequired: false,
    allowUnionTypes: true,
  });
  ajv.addKeyword({ keyword: 'x-fact', schemaType: 'object' });
  addFormats(ajv);
  ajv.addSchema(predicatesSchema);
  ajv.addSchema(factsSchema);
  ajv.addSchema(criteriaProgramSchema);
  ajv.addSchema(triageProgramSchema);
  return ajv;
}

const ajv = createAjv();

function compiled(id: string): ValidateFunction {
  const fn = ajv.getSchema(id);
  if (!fn) throw new Error(`schema not registered: ${id}`);
  return fn;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

function run(fn: ValidateFunction, data: unknown): ValidationResult {
  const ok = fn(data) === true;
  const errors = (fn.errors ?? []).map(
    (e: ErrorObject) => `${e.instancePath || '/'} ${e.message ?? 'invalid'}`,
  );
  return { ok, errors: ok ? [] : errors };
}

export const validateFacts = (data: unknown): ValidationResult =>
  run(compiled(factsSchema.$id), data);
export const validateCriteriaProgram = (data: unknown): ValidationResult =>
  run(compiled(criteriaProgramSchema.$id), data);
export const validatePredicate = (data: unknown): ValidationResult =>
  run(compiled(predicatesSchema.$id), data);
/** triage-program-1 (Daily Pulse): schema only; span grounding is gate T3 in @inclusion/trials/triage. */
export const validateTriageProgram = (data: unknown): ValidationResult =>
  run(compiled(triageProgramSchema.$id), data);
