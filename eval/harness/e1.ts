// E1, compiler accuracy (benchmark compiler-e1-v1). Each registry record goes through the
// production compiler path: compilerPrompt -> model -> parseCompilerOutput -> assemble (the same
// deterministic typing the console uses) -> gate G1 (schema) and G3 (verbatim spans).
//   recall      required hard criteria the program captures (any equivalent rule counts)
//   precision   hard rules that are right (required or listed as safe); a wrong hard rule can rule
//               an eligible person out, so this is the compiler's safety metric (target >= 95%)
//   spans       items whose span is a verbatim part of the record (G3; enforced again at publish)
//   soft        criteria that need a question for the care team and got one
//   traps       criteria where a tempting hard rule would rule people out, and none was emitted
// Two rules are equivalent when the engine gives them the same outcome (pass, fail, open) for every
// value of the fact: `ecog in [0,1]`, `ecog <= 1` and an exclusion `ecog >= 2` are one rule.
// Node only (the schema validator uses Ajv).
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import {
  assemble,
  COMPILER_RESPONSE_SCHEMA,
  compilerPrompt,
  DEFAULT_COMPILER_VERSION,
  isVerbatimSpan,
  normalizeText,
  parseCompilerOutput,
  registryText,
  sourceHash,
  type CompilerVersion,
  type CriteriaProgram1,
  type RegistryStudy,
} from '@inclusion/trials';
import {
  evaluate,
  factDef,
  outcomeOf,
  type CriterionKind,
  type Facts,
  type Outcome,
  type Predicate,
} from '../../apps/web/src/domain';
import { addDays, formatIsoDate, parseIsoDate } from '../../apps/web/src/domain/engine/dates';
import { isNotMeasured, type ModelBackend, type ModelTask } from './model';
import { rate, round4 } from './stats';

// ---------- benchmark format ----------

/** A hard rule as the engine runs it: a leaf predicate and the section it comes from. */
export interface Rule {
  readonly kind: CriterionKind;
  readonly fact: string;
  readonly op: string;
  readonly value: unknown;
}

export interface CriterionLabel {
  /** A distinctive, verbatim part of the criterion (after Markdown unescaping). */
  readonly anchor: string;
  readonly label: 'hard' | 'soft' | 'either' | 'omit';
  /** hard: any one alternative, all of whose rules must be present. */
  readonly alternatives?: readonly (readonly Rule[])[];
  /** Hard rules that are correct but not required. */
  readonly safeHard?: readonly Rule[];
  /** Facts where any hard rule not listed above could wrongly rule people out. */
  readonly trapFacts?: readonly string[];
  readonly why?: string;
}

export interface CompilerTrial {
  readonly study: RegistryStudy;
  readonly criteria: readonly CriterionLabel[];
}

export interface CompilerBenchmark {
  readonly id: string;
  readonly description: string;
  readonly trials: readonly CompilerTrial[];
}

// ---------- rule equivalence, by the engine's own evaluation ----------

const NOW = '2026-11-20';
const NOW_DATE = parseIsoDate(NOW) as NonNullable<ReturnType<typeof parseIsoDate>>;

function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.filter((v): v is number => typeof v === 'number');
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(numbersIn);
  return [];
}

/** Values of `fact` that separate any two of `rules`. */
export function probeValues(fact: string, rules: readonly Rule[]): unknown[] {
  const def = factDef(fact);
  if (!def) return [];
  const lo = def.minimum ?? 0;
  const hi = def.maximum ?? 1000;
  switch (def.kind) {
    case 'integer': {
      const out: number[] = [];
      for (let i = lo; i <= hi; i++) out.push(i);
      return out;
    }
    case 'number': {
      const pts = new Set<number>([lo, hi]);
      for (let i = 0; i <= 200; i++) pts.add(lo + ((hi - lo) * i) / 200);
      for (const b of rules.flatMap((r) => numbersIn(r.value)))
        for (const d of [0, 0.001, 0.01, 0.1]) {
          pts.add(b - d);
          pts.add(b + d);
        }
      return [...pts].filter((x) => x >= lo && x <= hi);
    }
    case 'enum':
      return [...def.domain];
    case 'boolean':
      return [true, false];
    case 'date': {
      const out: string[] = [];
      for (let d = 0; d <= 2000; d++) out.push(formatIsoDate(addDays(NOW_DATE, -d)));
      return out;
    }
    case 'set':
      return [[], ...def.domain.map((m) => [m]), [...def.domain]];
  }
}

function outcomeFor(rule: Rule, value: unknown): Outcome {
  const facts = { [rule.fact]: { value, observedAt: NOW, complete: true } } as unknown as Facts;
  const p = { op: rule.op, fact: rule.fact, value: rule.value } as unknown as Predicate;
  return outcomeOf(rule.kind, evaluate(p, facts, NOW_DATE).truth);
}

/** Same fact and the same outcome for every value: the engine cannot tell the two rules apart. */
export function equivalent(a: Rule, b: Rule): boolean {
  if (a.fact !== b.fact) return false;
  return probeValues(a.fact, [a, b]).every((v) => outcomeFor(a, v) === outcomeFor(b, v));
}

// ---------- scoring ----------

export interface CriterionResult {
  readonly anchor: string;
  readonly label: CriterionLabel['label'];
  /** hard: an equivalent hard rule was emitted; soft: a question covers it. */
  readonly covered: boolean;
  /** A required hard rule that became a question instead (conservative, but a recall miss). */
  readonly asSoft: boolean;
  /** The label names facts where a tempting hard rule would rule people out. */
  readonly trap: boolean;
  readonly trapViolated: boolean;
  /** omit: some rule or question was emitted for administrative or permissive text. */
  readonly omitViolated: boolean;
}

export interface TrialResult {
  readonly nctId: string;
  readonly pass: number;
  readonly measured: boolean;
  /** The reply parsed as JSON. */
  readonly valid: boolean;
  /** Gate G1 on the assembled program. */
  readonly schemaOk: boolean;
  readonly issues: number;
  readonly hard: number;
  readonly soft: number;
  readonly correctHard: number;
  readonly falsePositives: readonly Rule[];
  readonly spans: { readonly verbatim: number; readonly total: number };
  readonly criteria: readonly CriterionResult[];
  readonly rules: readonly Rule[];
}

const norm = (s: string): string => normalizeText(s).toLowerCase();

function overlaps(span: string, anchor: string): boolean {
  const s = norm(span);
  const a = norm(anchor);
  return s.includes(a) || (s.length >= 12 && a.includes(s));
}

const allowedRules = (t: CompilerTrial): Rule[] =>
  t.criteria.flatMap((c) => [...(c.alternatives ?? []).flat(), ...(c.safeHard ?? [])]);

/** Scores one assembled program against the trial's labels. */
export function scoreProgram(
  t: CompilerTrial,
  program: CriteriaProgram1 | null,
  pass = 1,
  measured = true,
): TrialResult {
  const rules: Rule[] = (program?.hard ?? []).flatMap((h) => {
    const x = h as unknown as { kind: CriterionKind; fact?: string; op: string; value?: unknown };
    return typeof x.fact === 'string'
      ? [{ kind: x.kind, fact: x.fact, op: x.op, value: x.value }]
      : [];
  });
  const soft = program?.soft ?? [];
  const allowed = allowedRules(t);
  const isAllowed = (r: Rule) => allowed.some((a) => equivalent(a, r));
  const has = (g: Rule) => rules.some((r) => equivalent(g, r));
  const items = program === null ? [] : [...program.hard, ...program.soft, ...program.burden];
  const text = normalizeText(registryText(t.study));
  const criteria = t.criteria.map((c): CriterionResult => {
    const questioned = soft.some((q) => overlaps(q.span, c.anchor));
    const hardCovered = (c.alternatives ?? []).some((alt) => alt.every(has));
    const covered = c.label === 'hard' ? hardCovered : c.label === 'soft' ? questioned : false;
    return {
      anchor: c.anchor,
      label: c.label,
      covered,
      asSoft: c.label === 'hard' && !hardCovered && questioned,
      trap: (c.trapFacts ?? []).length > 0,
      trapViolated: rules.some((r) => (c.trapFacts ?? []).includes(r.fact) && !isAllowed(r)),
      omitViolated:
        c.label === 'omit' &&
        [...(program?.hard ?? []), ...soft].some((i) => overlaps(i.span, c.anchor)),
    };
  });
  const falsePositives = rules.filter((r) => !isAllowed(r));
  return {
    nctId: t.study.nctId,
    pass,
    measured,
    valid: program !== null,
    schemaOk: program !== null && validateCriteriaProgram(program).ok,
    issues: 0,
    hard: rules.length,
    soft: soft.length,
    correctHard: rules.length - falsePositives.length,
    falsePositives,
    spans: {
      verbatim: items.filter((i) => isVerbatimSpan(i.span, text)).length,
      total: items.length,
    },
    criteria,
    rules,
  };
}

export interface E1Metrics {
  readonly trials: number;
  readonly compiles: number;
  readonly measured: number;
  readonly complete: boolean;
  readonly validRate: number | null;
  readonly schemaRate: number | null;
  readonly hardRecall: number | null;
  readonly hardPrecision: number | null;
  readonly spanGrounding: number | null;
  readonly softCoverage: number | null;
  readonly trapHandling: number | null;
  readonly omitted: number | null;
  /** Required hard criteria that became questions instead. */
  readonly hardAsSoft: number;
  /** Pass-1 vs pass-2 agreement of hard rules (G4), when two passes ran. */
  readonly doubleCompileAgreement: number | null;
}

/** Share of hard rules two compiles of the same trial agree on (equivalence, not text). */
export function agreement(a: readonly Rule[], b: readonly Rule[]): number | null {
  const union = a.length + b.length;
  if (union === 0) return null;
  const matched = a.filter((r) => b.some((s) => s.kind === r.kind && equivalent(r, s))).length;
  return (2 * matched) / union;
}

export function e1Metrics(trials: number, results: readonly TrialResult[]): E1Metrics {
  const m = results.filter((r) => r.measured);
  const crit = m.flatMap((r) => r.criteria);
  const hard = crit.filter((c) => c.label === 'hard');
  const soft = crit.filter((c) => c.label === 'soft');
  const traps = crit.filter((c) => c.trap);
  const omits = crit.filter((c) => c.label === 'omit');
  const sum = (f: (r: TrialResult) => number) => m.reduce((n, r) => n + f(r), 0);
  const pairs = [...new Set(m.map((r) => r.nctId))].flatMap((id) => {
    const p1 = m.find((r) => r.nctId === id && r.pass === 1);
    const p2 = m.find((r) => r.nctId === id && r.pass === 2);
    const a = p1 && p2 ? agreement(p1.rules, p2.rules) : null;
    return a === null ? [] : [a];
  });
  return {
    trials,
    compiles: results.length,
    measured: m.length,
    complete: m.length === results.length,
    validRate: round4(rate(m.filter((r) => r.valid).length, m.length)),
    schemaRate: round4(rate(m.filter((r) => r.schemaOk).length, m.length)),
    hardRecall: round4(rate(hard.filter((c) => c.covered).length, hard.length)),
    hardPrecision: round4(
      rate(
        sum((r) => r.correctHard),
        sum((r) => r.hard),
      ),
    ),
    spanGrounding: round4(
      rate(
        sum((r) => r.spans.verbatim),
        sum((r) => r.spans.total),
      ),
    ),
    softCoverage: round4(rate(soft.filter((c) => c.covered).length, soft.length)),
    trapHandling: round4(rate(traps.filter((c) => !c.trapViolated).length, traps.length)),
    omitted: round4(rate(omits.filter((c) => !c.omitViolated).length, omits.length)),
    hardAsSoft: hard.filter((c) => c.asSoft).length,
    doubleCompileAgreement: round4(
      rate(
        pairs.reduce((s, x) => s + x, 0),
        pairs.length,
      ),
    ),
  };
}

export interface E1Result {
  readonly benchmark: string;
  readonly compilerVersion: CompilerVersion;
  readonly metrics: E1Metrics;
  readonly trials: readonly TrialResult[];
}

export function planE1(
  bench: CompilerBenchmark,
  passes = 1,
  version: CompilerVersion = DEFAULT_COMPILER_VERSION,
): { trial: CompilerTrial; pass: number; task: ModelTask }[] {
  return bench.trials.flatMap((trial) =>
    Array.from({ length: passes }, (_, i) => ({
      trial,
      pass: i + 1,
      task: {
        kind: 'compile' as const,
        id: `e1:${trial.study.nctId}:p${i + 1}`,
        prompt: compilerPrompt(trial.study, version),
        schema: COMPILER_RESPONSE_SCHEMA,
        refs: [trial.study.nctId],
      },
    })),
  );
}

/** Runs E1. There is no rules-only compiler: without a backend nothing is measured. */
export async function runE1(
  bench: CompilerBenchmark,
  backend: ModelBackend,
  options: { readonly passes?: number; readonly version?: CompilerVersion } = {},
): Promise<E1Result> {
  const version = options.version ?? DEFAULT_COMPILER_VERSION;
  const trials: TrialResult[] = [];
  for (const { trial, pass, task } of planE1(bench, options.passes ?? 1, version)) {
    const answer = await backend.call(task);
    const measured = !isNotMeasured(answer);
    const r = answer.reply;
    const output =
      r.kind === 'TEXT'
        ? parseCompilerOutput(r.text)
        : r.kind === 'TOOL'
          ? parseCompilerOutput(JSON.stringify(r.args))
          : undefined;
    if (output === undefined) {
      trials.push(scoreProgram(trial, null, pass, measured));
      continue;
    }
    const { program, issues } = await assemble({
      study: trial.study,
      sourceHash: await sourceHash(trial.study),
      compilerVersion: version,
      output,
    });
    trials.push({ ...scoreProgram(trial, program, pass, measured), issues: issues.length });
  }
  return {
    benchmark: bench.id,
    compilerVersion: version,
    metrics: e1Metrics(bench.trials.length, trials),
    trials,
  };
}
