// Deterministic assembly: the model's proposal (CompilerOutput) plus the registry record become a
// criteria-program-1. The model never writes IDs, versions, hashes, phases, titles or sites, and
// every value is typed here against facts-onc-1. Anything that does not type-check is dropped and
// reported as an issue; validateCompiled sends a trial with issues to human review.
import { factDef, type FactDef } from '@inclusion/schema/catalog';
import type {
  CriteriaProgram1,
  HardCriterion,
  SoftQuestion,
} from '@inclusion/schema/generated/ts/criteria-program-1.d.ts';
import { CANCERS } from '../ctgov.ts';
import { questionHash } from '../hash.ts';
import type { RegistryStudy } from '../registry.ts';
import {
  BURDEN_ITEMS,
  HARD_OPS,
  KINDS,
  type BurdenItemName,
  type CompilerOutput,
  type CriterionKind,
  type HardOp,
} from './output.ts';

export type { CriteriaProgram1 };
export type BurdenItem = CriteriaProgram1['burden'][number];

export type IssueCode =
  | 'BAD_KIND'
  | 'UNKNOWN_FACT'
  | 'BAD_OP'
  | 'OP_FACT_MISMATCH'
  | 'BAD_VALUE'
  | 'OUT_OF_RANGE'
  | 'NOT_IN_DOMAIN'
  | 'EMPTY_SPAN'
  | 'TOO_LONG'
  | 'NO_FACTS'
  | 'BAD_ITEM'
  | 'DUPLICATE'
  | 'SCOPE_EMPTY'
  | 'SUMMARY_EMPTY'
  | 'TOO_MANY';

export interface CompileIssue {
  readonly where: 'hard' | 'soft' | 'burden' | 'scope' | 'plainSummary';
  /** Position in the model's list, when the issue is about one item. */
  readonly index?: number;
  readonly code: IssueCode;
}

export interface Assembled {
  readonly program: CriteriaProgram1;
  readonly issues: readonly CompileIssue[];
}

export interface AssembleInput {
  readonly study: RegistryStudy;
  readonly sourceHash: string;
  readonly compilerVersion: string;
  readonly output: CompilerOutput;
}

const MAX_HARD = 200;
const MAX_SOFT = 100;
const MAX_BURDEN = 20;
const MAX_SPAN = 1000;
const MAX_QUESTION = 300;
const MAX_SUMMARY = 1200;

type Scalar = string | number | boolean;
type Result<T> = { ok: true; value: T } | { ok: false; code: IssueCode };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(code: IssueCode): Result<T> => ({ ok: false, code });

const isKind = (k: string): k is CriterionKind => (KINDS as readonly string[]).includes(k);
const isOp = (o: string): o is HardOp => (HARD_OPS as readonly string[]).includes(o);

/** Which operators each fact kind accepts. */
const OPS_BY_KIND: Readonly<Record<FactDef['kind'], readonly HardOp[]>> = {
  integer: ['eq', 'in', 'notIn', 'gte', 'lte', 'between'],
  number: ['gte', 'lte', 'between'],
  enum: ['eq', 'in', 'notIn'],
  boolean: ['eq'],
  date: ['elapsedAtLeast', 'elapsedAtMost'],
  set: ['exists', 'absent'],
};

function list(v: string): string[] {
  return v
    .replace(/[[\]"']/g, '')
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter((x) => x !== '');
}

function number(f: FactDef, raw: string): Result<number> {
  const t = raw.trim().replace(/%$/, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return fail('BAD_VALUE');
  const n = Number(t);
  if (f.kind === 'integer' && !Number.isInteger(n)) return fail('BAD_VALUE');
  if ((f.minimum !== null && n < f.minimum) || (f.maximum !== null && n > f.maximum)) {
    return fail('OUT_OF_RANGE');
  }
  return ok(n);
}

function scalar(f: FactDef, raw: string): Result<Scalar> {
  if (f.kind === 'integer' || f.kind === 'number') return number(f, raw);
  if (f.kind === 'boolean') {
    const t = raw.trim().toLowerCase();
    return t === 'true' ? ok(true) : t === 'false' ? ok(false) : fail('BAD_VALUE');
  }
  const v = raw.trim().toUpperCase();
  return f.domain.includes(v) ? ok(v) : fail('NOT_IN_DOMAIN');
}

function scalars(f: FactDef, raw: string): Result<[Scalar, ...Scalar[]]> {
  const out: Scalar[] = [];
  for (const item of list(raw)) {
    const r = scalar(f, item);
    if (!r.ok) return r;
    if (!out.includes(r.value)) out.push(r.value);
  }
  const [first, ...rest] = out;
  return first === undefined ? fail('BAD_VALUE') : ok([first, ...rest]);
}

function window(raw: string): Result<{ days: number } | { months: number }> {
  const m = raw
    .trim()
    .toLowerCase()
    .match(/^(\d+)\s*(d|days?|w|weeks?|m|mo|months?|y|years?)$/);
  if (m === null) return fail('BAD_VALUE');
  const n = Number(m[1]);
  const unit = m[2] ?? '';
  if (unit.startsWith('d')) return n <= 36500 ? ok({ days: n }) : fail('OUT_OF_RANGE');
  if (unit.startsWith('w')) return n * 7 <= 36500 ? ok({ days: n * 7 }) : fail('OUT_OF_RANGE');
  if (unit.startsWith('y')) return n * 12 <= 1200 ? ok({ months: n * 12 }) : fail('OUT_OF_RANGE');
  return n <= 1200 ? ok({ months: n }) : fail('OUT_OF_RANGE');
}

type Leaf = Pick<HardCriterion, 'op' | 'fact' | 'value'>;

/** Types one rule's string value for its fact and operator. */
export function typeValue(fact: FactDef, op: HardOp, raw: string): Result<Leaf> {
  if (!OPS_BY_KIND[fact.kind].includes(op)) return fail('OP_FACT_MISMATCH');
  const leaf = (value: unknown): Result<Leaf> => ok({ op, fact: fact.id, value } as Leaf);
  switch (op) {
    case 'eq': {
      const r = scalar(fact, raw);
      return r.ok ? leaf(r.value) : r;
    }
    case 'in':
    case 'notIn': {
      const r = scalars(fact, raw);
      return r.ok ? leaf(r.value) : r;
    }
    case 'gte':
    case 'lte': {
      const r = number(fact, raw);
      return r.ok ? leaf(r.value) : r;
    }
    case 'between': {
      const parts = raw.split(/\s*(?:,|to|–|—)\s*|\s+-\s+/).filter((p) => p.trim() !== '');
      if (parts.length !== 2) return fail('BAD_VALUE');
      const lo = number(fact, parts[0] ?? '');
      const hi = number(fact, parts[1] ?? '');
      if (!lo.ok) return lo;
      if (!hi.ok) return hi;
      return lo.value <= hi.value ? leaf({ min: lo.value, max: hi.value }) : fail('BAD_VALUE');
    }
    case 'exists':
    case 'absent': {
      const members = list(raw).map((m) => m.toUpperCase());
      if (members.length === 0) return fail('BAD_VALUE');
      if (!members.every((m) => fact.domain.includes(m))) return fail('NOT_IN_DOMAIN');
      return leaf([...new Set(members)]);
    }
    case 'elapsedAtLeast':
    case 'elapsedAtMost': {
      const r = window(raw);
      return r.ok ? leaf(r.value) : r;
    }
  }
}

const BURDEN_VALUE: Readonly<Record<BurdenItemName, RegExp>> = {
  VISIT_FREQUENCY: /^(EVERY_[1-9][0-9]?_WEEKS|WEEKLY|MONTHLY)$/,
  NEW_BIOPSY: /^(REQUIRED|OPTIONAL|NOT_REQUIRED)$/,
  PLACEBO: /^(YES|NO)$/,
  RANDOMIZED: /^(YES|NO|RATIO_[1-9][0-9]?_[1-9][0-9]?)$/,
  DURATION: /^(UNTIL_PROGRESSION|[1-9][0-9]{0,2}_MONTHS)$/,
  TRAVEL_SUPPORT: /^(YES|NO)$/,
  OVERNIGHT_STAY: /^(YES|NO)$/,
  INFUSIONS: /^(YES|NO)$/,
};

function span(raw: string): Result<string> {
  const t = raw.trim();
  if (t === '') return fail('EMPTY_SPAN');
  return t.length > MAX_SPAN ? fail('TOO_LONG') : ok(t);
}

export async function assemble(input: AssembleInput): Promise<Assembled> {
  const { study, output } = input;
  const issues: CompileIssue[] = [];

  // ---- hard rules ----
  const hard: HardCriterion[] = [];
  const seenHard = new Set<string>();
  output.hard.forEach((h, index) => {
    const bad = (code: IssueCode) => issues.push({ where: 'hard', index, code });
    if (!isKind(h.kind)) return bad('BAD_KIND');
    const fact = factDef(h.fact);
    if (fact === undefined) return bad('UNKNOWN_FACT');
    if (!isOp(h.op)) return bad('BAD_OP');
    const leaf = typeValue(fact, h.op, h.value);
    if (!leaf.ok) return bad(leaf.code);
    const sp = span(h.span);
    if (!sp.ok) return bad(sp.code);
    const sig = JSON.stringify([h.kind, leaf.value]);
    if (seenHard.has(sig)) return bad('DUPLICATE');
    if (hard.length === MAX_HARD) return bad('TOO_MANY');
    seenHard.add(sig);
    const rescreened = h.rescreened;
    hard.push({
      id: `h${hard.length + 1}`,
      kind: h.kind,
      key: rescreened ? false : h.key,
      span: sp.value,
      ...leaf.value,
      ...(rescreened ? { rescreened: true } : {}),
    } as HardCriterion);
  });

  // ---- soft questions ----
  const soft: SoftQuestion[] = [];
  const seenSoft = new Set<string>();
  for (const [index, q] of output.soft.entries()) {
    const bad = (code: IssueCode) => issues.push({ where: 'soft', index, code });
    if (!isKind(q.kind)) {
      bad('BAD_KIND');
      continue;
    }
    const question = q.question.trim();
    const plainQuestion = q.plainQuestion.trim();
    if (question === '' || plainQuestion === '') {
      bad('BAD_VALUE');
      continue;
    }
    if (question.length > MAX_QUESTION || plainQuestion.length > MAX_QUESTION) {
      bad('TOO_LONG');
      continue;
    }
    const facts = [...new Set(q.facts)].filter((f) => factDef(f) !== undefined).slice(0, 8);
    if (facts.length === 0) {
      bad('NO_FACTS');
      continue;
    }
    const sp = span(q.span);
    if (!sp.ok) {
      bad(sp.code);
      continue;
    }
    const qhash = await questionHash(question);
    if (seenSoft.has(`${q.kind}|${qhash}`)) {
      bad('DUPLICATE');
      continue;
    }
    if (soft.length === MAX_SOFT) {
      bad('TOO_MANY');
      continue;
    }
    seenSoft.add(`${q.kind}|${qhash}`);
    soft.push({
      id: `s${soft.length + 1}`,
      kind: q.kind,
      key: q.key,
      span: sp.value,
      question,
      plainQuestion,
      facts: facts as SoftQuestion['facts'],
      qhash,
    });
  }

  // ---- burden ----
  const burden: BurdenItem[] = [];
  const seenBurden = new Set<string>();
  output.burden.forEach((x, index) => {
    const bad = (code: IssueCode) => issues.push({ where: 'burden', index, code });
    if (!(BURDEN_ITEMS as readonly string[]).includes(x.item)) return bad('BAD_ITEM');
    const item = x.item as BurdenItemName;
    const value = x.value
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    if (!BURDEN_VALUE[item].test(value)) return bad('BAD_VALUE');
    const sp = span(x.span);
    if (!sp.ok) return bad(sp.code);
    if (seenBurden.has(item)) return bad('DUPLICATE');
    if (burden.length === MAX_BURDEN) return bad('TOO_MANY');
    seenBurden.add(item);
    burden.push({ item, value, span: sp.value });
  });

  // ---- scope and summary ----
  // An empty scope fails G1 (minItems 1) and the issue sends the trial to review.
  const scope = CANCERS.filter((c) => output.scope.includes(c));
  if (scope.length === 0) issues.push({ where: 'scope', code: 'SCOPE_EMPTY' });
  let plainSummary = output.plainSummary.trim();
  if (plainSummary === '') issues.push({ where: 'plainSummary', code: 'SUMMARY_EMPTY' });
  else if (plainSummary.length > MAX_SUMMARY) {
    issues.push({ where: 'plainSummary', code: 'TOO_LONG' });
    plainSummary = '';
  }

  const program = {
    nctId: study.nctId,
    schemaVersion: 'facts-onc-1',
    programVersion: 'criteria-program-1',
    compilerVersion: input.compilerVersion,
    sourceHash: input.sourceHash,
    scope,
    phase: study.phases.length > 0 ? [...study.phases] : ['NA'],
    ...(study.startDate === undefined ? {} : { startDate: study.startDate }),
    ...(study.lastUpdated === undefined ? {} : { lastUpdated: study.lastUpdated }),
    title: study.title,
    plainSummary,
    // Sites are never compiled: publication and every bundle take them fresh from the registry.
    sites: [],
    hard,
    soft,
    burden,
    review: { status: 'NEEDS_REVIEW' },
  } as unknown as CriteriaProgram1;

  return { program, issues };
}
