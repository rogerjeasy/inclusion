// The compiler's model contract: the JSON the model must return (sent as the response schema),
// before deterministic code types it and assembles a criteria-program-1 (assemble.ts).
// Values are strings on purpose: the model-selection benchmark (eval/RESULTS.md) showed models are
// reliable with one string value per rule, and code parses it against facts-onc-1.
import { FACTS } from '@inclusion/schema/catalog';
import { CANCERS } from '../ctgov.ts';

export const HARD_OPS = [
  'eq',
  'in',
  'notIn',
  'gte',
  'lte',
  'between',
  'exists',
  'absent',
  'elapsedAtLeast',
  'elapsedAtMost',
] as const;
export type HardOp = (typeof HARD_OPS)[number];

export const BURDEN_ITEMS = [
  'VISIT_FREQUENCY',
  'NEW_BIOPSY',
  'PLACEBO',
  'RANDOMIZED',
  'DURATION',
  'TRAVEL_SUPPORT',
  'OVERNIGHT_STAY',
  'INFUSIONS',
] as const;
export type BurdenItemName = (typeof BURDEN_ITEMS)[number];

export const KINDS = ['INCLUSION', 'EXCLUSION'] as const;
export type CriterionKind = (typeof KINDS)[number];

export const FACT_IDS: readonly string[] = [...FACTS.keys()];

/** What the model returns. Every field is untrusted until assemble() has checked it. */
export interface CompilerOutput {
  readonly scope: readonly string[];
  readonly plainSummary: string;
  readonly hard: readonly {
    readonly kind: string;
    readonly fact: string;
    readonly op: string;
    readonly value: string;
    readonly key: boolean;
    readonly rescreened: boolean;
    readonly span: string;
  }[];
  readonly soft: readonly {
    readonly kind: string;
    readonly key: boolean;
    readonly question: string;
    readonly plainQuestion: string;
    readonly facts: readonly string[];
    readonly span: string;
  }[];
  readonly burden: readonly {
    readonly item: string;
    readonly value: string;
    readonly span: string;
  }[];
}

const str = { type: 'string' } as const;
const bool = { type: 'boolean' } as const;
const strEnum = (values: readonly string[]) => ({ type: 'string', enum: [...values] });

/** JSON Schema for `generationConfig.responseJsonSchema` (Firebase AI Logic, Gemini). */
export const COMPILER_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    scope: { type: 'array', items: strEnum(CANCERS) },
    plainSummary: str,
    hard: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: strEnum(KINDS),
          fact: strEnum(FACT_IDS),
          op: strEnum(HARD_OPS),
          value: str,
          key: bool,
          rescreened: bool,
          span: str,
        },
        required: ['kind', 'fact', 'op', 'value', 'key', 'rescreened', 'span'],
      },
    },
    soft: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: strEnum(KINDS),
          key: bool,
          question: str,
          plainQuestion: str,
          facts: { type: 'array', items: strEnum(FACT_IDS) },
          span: str,
        },
        required: ['kind', 'key', 'question', 'plainQuestion', 'facts', 'span'],
      },
    },
    burden: {
      type: 'array',
      items: {
        type: 'object',
        properties: { item: strEnum(BURDEN_ITEMS), value: str, span: str },
        required: ['item', 'value', 'span'],
      },
    },
  },
  required: ['scope', 'plainSummary', 'hard', 'soft', 'burden'],
} as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const b = (v: unknown): boolean => v === true;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objs = (v: unknown): Obj[] => arr(v).filter(isObj);

/**
 * Narrows the model's reply to CompilerOutput without trusting its shape. Returns undefined when
 * the reply is not a JSON object at all (the whole compile then fails and is retried).
 */
export function parseCompilerOutput(text: string): CompilerOutput | undefined {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObj(json)) return undefined;
  return {
    scope: arr(json.scope).map(s),
    plainSummary: s(json.plainSummary),
    hard: objs(json.hard).map((h) => ({
      kind: s(h.kind),
      fact: s(h.fact),
      op: s(h.op),
      value: typeof h.value === 'number' ? String(h.value) : s(h.value),
      key: b(h.key),
      rescreened: b(h.rescreened),
      span: s(h.span),
    })),
    soft: objs(json.soft).map((q) => ({
      kind: s(q.kind),
      key: b(q.key),
      question: s(q.question),
      plainQuestion: s(q.plainQuestion),
      facts: arr(q.facts).map(s),
      span: s(q.span),
    })),
    burden: objs(json.burden).map((x) => ({ item: s(x.item), value: s(x.value), span: s(x.span) })),
  };
}
