// Validation gates (TRI-02, architecture §7.1): deterministic checks between a compiled candidate
// and publication. G4 (double compilation): each trial is compiled twice, with prompt A and the
// reworded prompt B, and a trial whose two readings agree on fewer than `double_compile_threshold`
// of their hard rules goes to review. A candidate compiled once (double compilation switched off,
// or written before G4) skips G4, and its human audit sample rises to 25% to make up for it.
import type {
  CriteriaProgram1,
  HardCriterion,
} from '@inclusion/schema/generated/ts/criteria-program-1.d.ts';
import { validateCriteriaProgram } from '@inclusion/schema/validate';
import type { CompileIssue } from './compile/assemble.ts';
import { sha256Hex } from './hash.ts';
import type { RegistryStudy } from './registry.ts';
import { compareRules, ruleLabel, sameScope } from './rules.ts';
import { isVerbatimSpan, normalizeText, registryText } from './text.ts';

export type Gate = 'G1' | 'G2' | 'G3' | 'G4' | 'G5';

export interface GateFailure {
  readonly gate: Gate;
  readonly code: string;
  /** A criterion ID or a short, non-free-text detail. Never patient data (there is none here). */
  readonly detail?: string;
}

/** Gate G4's measurement, kept for the reviewer and shipped as `review.doubleCompileAgreement`. */
export interface DoubleCompile {
  /** Hard-rule agreement of the two passes (0–1). */
  readonly agreement: number;
  readonly threshold: number;
  /** IDs of pass A's hard rules that pass B did not produce. */
  readonly onlyA: readonly string[];
  /** Pass B's hard rules that pass A did not produce (content labels; pass B is never published). */
  readonly onlyB: readonly string[];
  readonly scopeAgrees: boolean;
}

export interface GateResult {
  readonly pass: boolean;
  readonly failures: readonly GateFailure[];
  /** The program with any non-verbatim items removed (G3 drops them). */
  readonly program: CriteriaProgram1;
  /** Present when the candidate was compiled twice. */
  readonly doubleCompile?: DoubleCompile;
}

/** Audit sample for a candidate compiled once, without G4 (Remote Config cannot lower it). */
export const SINGLE_PASS_REVIEW_SAMPLE_RATE = 0.25;
/** Audit sample once G4 has run (Remote Config `review_sample_rate`). */
export const DOUBLE_PASS_REVIEW_SAMPLE_RATE = 0.1;
/** Remote Config `double_compile_threshold`: below this agreement a trial goes to review. */
export const DEFAULT_DOUBLE_COMPILE_THRESHOLD = 0.9;
/** Plain summaries target grade 6–8; above this grade the trial goes to review. */
export const MAX_READING_GRADE = 10;
const BANNED = /\beligib(le|ility)\b/i;

// ---------- G2: registry cross-check ----------

const AGE_UNITS: Readonly<Record<string, number>> = {
  year: 1,
  month: 1 / 12,
  week: 7 / 365.25,
  day: 1 / 365.25,
  hour: 1 / 8766,
  minute: 1 / 525960,
};

/** "18 Years" → 18, "6 Months" → 0.5; undefined for absent or unparseable values. */
export function registryAgeYears(v: string | undefined): number | undefined {
  const m = v?.trim().match(/^(\d+(?:\.\d+)?)\s*(year|month|week|day|hour|minute)s?$/i);
  if (!m) return undefined;
  return Number(m[1]) * (AGE_UNITS[(m[2] ?? '').toLowerCase()] ?? NaN);
}

interface Bounds {
  min?: number;
  max?: number;
  /** An age rule the cross-check cannot model (eq, in, notIn, an excluded range): fail closed. */
  unsupported?: true;
}

/** The age range the compiled hard rules allow, from inclusion bounds and exclusion complements. */
export function compiledAgeBounds(hard: readonly HardCriterion[]): Bounds {
  const b: Bounds = {};
  const raiseMin = (n: number) => (b.min = b.min === undefined ? n : Math.max(b.min, n));
  const lowerMax = (n: number) => (b.max = b.max === undefined ? n : Math.min(b.max, n));
  for (const h of hard) {
    if (!('fact' in h) || h.fact !== 'age_years') continue;
    const v = h.value as unknown;
    const inc = h.kind === 'INCLUSION';
    if (h.op === 'gte' && typeof v === 'number') {
      if (inc) raiseMin(v);
      else lowerMax(v - 1);
    } else if (h.op === 'lte' && typeof v === 'number') {
      if (inc) lowerMax(v);
      else raiseMin(v + 1);
    } else if (h.op === 'between' && inc && typeof v === 'object' && v !== null) {
      const r = v as { min: number; max: number };
      raiseMin(r.min);
      lowerMax(r.max);
    } else {
      b.unsupported = true;
    }
  }
  return b;
}

const SEXES = ['FEMALE', 'MALE'] as const;

/** The sexes the compiled rules allow; `unsupported` when a rule's shape is not one we model. */
export function compiledSexes(hard: readonly HardCriterion[]): {
  allowed?: Set<string>;
  unsupported?: true;
} {
  let allowed: Set<string> | undefined;
  for (const h of hard) {
    if (!('fact' in h) || h.fact !== 'sex_at_birth') continue;
    const listed = h.op === 'eq' || h.op === 'in' || h.op === 'notIn';
    if (!listed) return { unsupported: true };
    const vals = new Set((Array.isArray(h.value) ? h.value : [h.value]).map(String));
    const complement = new Set(SEXES.filter((x) => !vals.has(x)));
    // Allowed sexes: INCLUSION in → listed; INCLUSION notIn → the rest;
    // EXCLUSION in → the rest; EXCLUSION notIn → listed.
    const positive = (h.kind === 'INCLUSION') === (h.op !== 'notIn');
    const set = positive ? vals : complement;
    allowed = allowed === undefined ? set : new Set([...allowed].filter((x) => set.has(x)));
  }
  return allowed === undefined ? {} : { allowed };
}

export function crossCheck(program: CriteriaProgram1, study: RegistryStudy): GateFailure[] {
  const out: GateFailure[] = [];
  const reg = {
    min: registryAgeYears(study.eligibility.minimumAge),
    max: registryAgeYears(study.eligibility.maximumAge),
  };
  const c = compiledAgeBounds(program.hard);
  if (c.unsupported) out.push({ gate: 'G2', code: 'AGE_RULE_UNSUPPORTED' });
  // Compare whole years: "18 Years" and age_years >= 18 agree; a compiled bound the registry
  // does not state is a disagreement (it could rule people out on a misread).
  const differs = (a: number | undefined, b: number | undefined) =>
    a !== undefined && (b === undefined || Math.floor(a) !== Math.floor(b));
  if (differs(c.min, reg.min)) out.push({ gate: 'G2', code: 'AGE_MIN_MISMATCH' });
  if (differs(c.max, reg.max)) out.push({ gate: 'G2', code: 'AGE_MAX_MISMATCH' });

  const sex = compiledSexes(program.hard);
  if (sex.unsupported) out.push({ gate: 'G2', code: 'SEX_RULE_UNSUPPORTED' });
  if (sex.allowed !== undefined) {
    const regSex = study.eligibility.sex;
    const expected: readonly string[] = regSex === 'ALL' ? SEXES : [regSex];
    if (sex.allowed.size !== expected.length || !expected.every((x) => sex.allowed?.has(x))) {
      out.push({ gate: 'G2', code: 'SEX_MISMATCH' });
    }
  }
  return out;
}

// ---------- G5: sanity ----------

function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  const groups = w
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '')
    .match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

/**
 * Words a plain summary can't avoid: the drug and condition names. They are scored as one
 * syllable, so "pembrolizumab" or "adenocarcinoma" don't make a short, plain sentence look like
 * clinician prose. Drug-name stems (INN suffixes) are recognized even when the registry spells the
 * drug differently, and a term in parentheses (an explanation of a plain word) is not scored.
 */
const DRUG_STEM =
  /(?:mab|nib|lib|ciclib|parib|platin|taxel|rubicin|mustine|tecan|mide|stat|stin|trozole|strant|fene|sertib|lisib|gene|cel|leucel)$/i;
const UNAVOIDABLE = new Set([
  'chemotherapy',
  'immunotherapy',
  'radiotherapy',
  'radiation',
  'biopsy',
  'placebo',
  'carcinoma',
  'adenocarcinoma',
  'metastatic',
  'hormone',
  'antibody',
  'conjugate',
  'mutation',
  'receptor',
]);

function exemptWords(names: readonly string[]): Set<string> {
  const out = new Set<string>(UNAVOIDABLE);
  for (const n of names) for (const w of n.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []) out.add(w);
  return out;
}

/**
 * Flesch–Kincaid grade level; a heuristic, good enough to catch clinician-grade summaries.
 * `exempt` words (drug and condition names) count as one syllable.
 */
export function readingGrade(text: string, exempt: ReadonlySet<string> = new Set()): number {
  const scored = text.replace(/\([^)]*\)/g, ' ');
  const words = scored.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
  if (words.length === 0) return 0;
  const sentences = Math.max(1, (scored.match(/[.!?]+(\s|$)/g) ?? []).length);
  const syl = words.reduce((n, w) => {
    const lw = w.toLowerCase();
    return n + (exempt.has(lw) || DRUG_STEM.test(lw) ? 1 : syllables(w));
  }, 0);
  return 0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59;
}

/** The names a summary may use without penalty, from the trial's own registry record. */
export function summaryVocabulary(
  study: Pick<RegistryStudy, 'interventions' | 'conditions' | 'keywords' | 'arms'>,
): Set<string> {
  return exemptWords([
    ...study.interventions.map((i) => i.name),
    ...study.arms.flatMap((a) => a.interventions),
    ...study.conditions,
    ...study.keywords,
  ]);
}

export function sanity(
  program: CriteriaProgram1,
  vocabulary: ReadonlySet<string> = new Set(),
): GateFailure[] {
  const out: GateFailure[] = [];
  const inclusion = [...program.hard, ...program.soft].some((c) => c.kind === 'INCLUSION');
  if (!inclusion) out.push({ gate: 'G5', code: 'NO_INCLUSION_CRITERIA' });
  if (BANNED.test(program.plainSummary))
    out.push({ gate: 'G5', code: 'BANNED_WORD', detail: 'plainSummary' });
  for (const s of program.soft) {
    if (BANNED.test(s.plainQuestion)) out.push({ gate: 'G5', code: 'BANNED_WORD', detail: s.id });
  }
  if (readingGrade(program.plainSummary, vocabulary) > MAX_READING_GRADE) {
    out.push({ gate: 'G5', code: 'READING_GRADE' });
  }
  return out;
}

// ---------- all gates ----------

export interface GateInput {
  readonly program: CriteriaProgram1;
  readonly issues: readonly CompileIssue[];
  readonly study: RegistryStudy;
  /** Pass B of the same record (gate G4). Absent for a single-pass candidate. */
  readonly second?: CriteriaProgram1;
  /** Remote Config `double_compile_threshold`. */
  readonly threshold?: number;
}

/** G4: the two passes must agree on their hard rules and on the cancers the trial enrolls. */
export function doubleCompileGate(
  a: CriteriaProgram1,
  b: CriteriaProgram1,
  threshold: number,
): { failures: GateFailure[]; result: DoubleCompile } {
  const c = compareRules(a, b);
  const result: DoubleCompile = {
    agreement: c.agreement,
    threshold,
    onlyA: c.onlyA.map((h) => h.id),
    onlyB: c.onlyB.map(ruleLabel).map((l) => l.slice(0, 200)),
    scopeAgrees: sameScope(a, b),
  };
  const failures: GateFailure[] = [];
  if (c.agreement < threshold) {
    failures.push({ gate: 'G4', code: 'LOW_AGREEMENT', detail: c.agreement.toFixed(2) });
  }
  if (!result.scopeAgrees) failures.push({ gate: 'G4', code: 'SCOPE_DISAGREES' });
  return { failures, result };
}

export function runGates({
  program,
  issues,
  study,
  second,
  threshold = DEFAULT_DOUBLE_COMPILE_THRESHOLD,
}: GateInput): GateResult {
  const failures: GateFailure[] = [];

  // G3 first: items without a verbatim span are dropped, and the rest of the gates see the
  // program as it would be published.
  const text = normalizeText(registryText(study));
  const verbatim = <T extends { span: string }>(items: readonly T[]) =>
    items.filter((i) => isVerbatimSpan(i.span, text));
  const keep = <T extends { span: string; id?: string }>(items: readonly T[], label: string): T[] =>
    items.filter((i) => {
      if (isVerbatimSpan(i.span, text)) return true;
      failures.push({ gate: 'G3', code: 'SPAN_NOT_VERBATIM', detail: i.id ?? label });
      return false;
    });
  const cleaned = {
    ...program,
    hard: keep(program.hard, 'hard'),
    soft: keep(program.soft, 'soft'),
    burden: program.burden.filter((b) => {
      if (isVerbatimSpan(b.span, text)) return true;
      failures.push({ gate: 'G3', code: 'SPAN_NOT_VERBATIM', detail: b.item });
      return false;
    }),
  } as CriteriaProgram1;

  // G1: schema, plus anything the assembler had to drop.
  const schema = validateCriteriaProgram(cleaned);
  for (const e of schema.errors.slice(0, 20)) {
    failures.push({ gate: 'G1', code: 'SCHEMA', detail: e.slice(0, 120) });
  }
  for (const i of issues) {
    failures.push({ gate: 'G1', code: `DROPPED_${i.code}`, detail: `${i.where}${i.index ?? ''}` });
  }

  if (schema.ok) {
    failures.push(...crossCheck(cleaned, study));
    failures.push(...sanity(cleaned, summaryVocabulary(study)));
  }

  // G4: pass B is compared as it would have been published too (its ungrounded rules dropped).
  let doubleCompile: DoubleCompile | undefined;
  if (second !== undefined) {
    const b = { ...second, hard: verbatim(second.hard) } as CriteriaProgram1;
    const g4 = doubleCompileGate(cleaned, b, threshold);
    failures.push(...g4.failures);
    doubleCompile = g4.result;
  }
  return {
    pass: failures.length === 0,
    failures,
    program: cleaned,
    ...(doubleCompile === undefined ? {} : { doubleCompile }),
  };
}

/** Deterministic audit sample: the same trial version is always in or out. */
export async function inReviewSample(
  nctId: string,
  sourceHash: string,
  rate: number,
): Promise<boolean> {
  const h = await sha256Hex(`${nctId}|${sourceHash}`);
  return parseInt(h.slice(0, 8), 16) / 0x1_0000_0000 < rate;
}

/** The audit sample rate for a candidate: lower once G4 has checked it, never below for one pass. */
export function auditSampleRate(doubleCompiled: boolean, remoteRate: number): number {
  return doubleCompiled ? remoteRate : Math.max(remoteRate, SINGLE_PASS_REVIEW_SAMPLE_RATE);
}

/** The program as published: current registry sites and the review status. */
export function publishable(
  program: CriteriaProgram1,
  study: RegistryStudy,
  review: CriteriaProgram1['review'],
): CriteriaProgram1 {
  return { ...program, sites: [...study.sites], review };
}
