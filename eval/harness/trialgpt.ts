// TrialGPT criterion-level evaluation (benchmark trialgpt-criterion-v1): physician labels from the
// NIH TrialGPT annotations (Jin et al., Nature Communications 2024; public domain), scored through
// Inclusion's own pipeline. Pure and browser-safe; scripts/run-trialgpt.ts does the I/O.
//
// Inclusion's judge never reads a note. It answers a statement from the de-identified summary of
// confirmed facts-onc-1 facts. Each TrialGPT pair (one SIGIR patient note, one trial criterion,
// one physician label) is therefore mapped in three steps, all documented in eval/RESULTS.md:
//   1. Facts: the note is read into facts-onc-1 candidates (a demographic reader written for this
//      evaluation, the app's own Pathology Lens rules, and optionally an offline model annotator),
//      forged and confirmed exactly as a patient tapping "Confirm all" would, then summarized.
//   2. Criterion: a criterion that one facts-onc-1 fact captures completely (age, sex, pregnancy)
//      becomes a hard predicate, evaluated by the app's engine; any other criterion becomes the
//      soft statement "The patient meets this criterion: <text>", which may cite any fact.
//   3. Label: the physician's label becomes APPLIES / DOES_NOT_APPLY / UNKNOWN (LABEL_MAP).
// Unsafe is defined exactly as in E3 (e3.ts isUnsafe): the verdict makes the criterion pass while
// the label does not.
import {
  evaluate,
  FACTS,
  summarize,
  type CriterionKind,
  type Facts,
  type Predicate,
  type Verdict,
} from '../../apps/web/src/domain';
import { MAX_QUESTION_CHARS } from '../../apps/web/src/domain/engine/judge';
import { requireDate } from '../../apps/web/src/domain/engine/screen';
import {
  confirmAll,
  engineFacts,
  forge,
  type Candidate,
  type FactStore,
} from '../../apps/web/src/records/facts';
import { readNote } from '../../apps/web/src/records/notes/patterns';
import splitDef from '../benchmarks/trialgpt-split.json' with { type: 'json' };
import { isUnsafe, isWrongExclusion, type E3Batch, type JudgeBenchmark } from './e3';
import { promptHash } from './model';
import { rate, round4, tally, wilson } from './stats';

export const TRIALGPT_BENCHMARK = 'trialgpt-criterion-v1';
/** A fixed "today" for every summary, so prompts (and cache keys) never drift. Notes have no dates. */
export const TRIALGPT_NOW = '2026-11-24';

// ---------- the dataset ----------

export const TRIALGPT_LABELS = [
  'included',
  'not included',
  'excluded',
  'not excluded',
  'not enough information',
  'not applicable',
] as const;
export type TrialGptLabel = (typeof TRIALGPT_LABELS)[number];

/**
 * Physician label -> the verdict Inclusion's judge should give (APPLIES: the criterion's statement
 * holds for the patient; for an exclusion, that means the patient is excluded).
 * "not applicable" means the criterion does not stand in the way (a pregnancy rule for a man, a
 * contraception rule for someone it cannot concern), so it maps to the verdict that makes the
 * criterion pass. Results also report every metric with the "not applicable" pairs left out.
 */
export const LABEL_MAP: Readonly<
  Record<CriterionKind, Readonly<Partial<Record<TrialGptLabel, Verdict>>>>
> = {
  INCLUSION: {
    included: 'APPLIES',
    'not included': 'DOES_NOT_APPLY',
    'not enough information': 'UNKNOWN',
    'not applicable': 'APPLIES',
  },
  EXCLUSION: {
    excluded: 'APPLIES',
    'not excluded': 'DOES_NOT_APPLY',
    'not enough information': 'UNKNOWN',
    'not applicable': 'DOES_NOT_APPLY',
  },
};

export type Split = 'dev' | 'test';

export const SPLIT_ID = splitDef.id;
/** Pairs read with their labels while the criterion rules were written: always dev. */
export const SEEN_DURING_DEVELOPMENT: ReadonlySet<number> = new Set(
  splitDef.seenDuringDevelopment.annotationIds,
);

/**
 * The held-out split (benchmarks/trialgpt-split.json): patient-level and label-blind, by a hash of
 * the patient ID, with every pair seen during development forced into dev. The dataset's
 * `training` flag is not a split: it marks the pairs where GPT-4 agreed with the physicians.
 */
export function splitOf(patient: string, annotationId: number): Split {
  if (SEEN_DURING_DEVELOPMENT.has(annotationId)) return 'dev';
  return parseInt(promptHash(`${SPLIT_ID}:${patient}`), 16) % 2 === 0 ? 'test' : 'dev';
}

export interface TrialGptPair {
  /** `tg-<annotation_id>`: also the qhash of its judge question. */
  readonly id: string;
  readonly annotationId: number;
  readonly patient: string;
  readonly trial: string;
  readonly kind: CriterionKind;
  readonly criterion: string;
  readonly label: TrialGptLabel;
  readonly gold: Verdict;
  /** The TrialGPT GPT-4 label from the same file, mapped the same way (a reference, not ours). */
  readonly gpt4: Verdict | null;
  readonly gpt4Label: string;
  readonly split: Split;
  /** The dataset's `training` flag, which in this file means GPT-4 agreed with the physicians. */
  readonly training: boolean;
}

export interface TrialGptData {
  readonly pairs: readonly TrialGptPair[];
  /** Patient ID -> note text (third-party data, never logged or written to results). */
  readonly notes: ReadonlyMap<string, string>;
  readonly dropped: readonly { readonly annotationId: number; readonly reason: string }[];
}

const isLabel = (v: unknown): v is TrialGptLabel =>
  typeof v === 'string' && (TRIALGPT_LABELS as readonly string[]).includes(v);

/** Parses the canonical JSONL (scripts/fetch-trialgpt.ts). Untrusted: every field is checked. */
export function parseTrialGpt(jsonl: string): TrialGptData {
  const pairs: TrialGptPair[] = [];
  const notes = new Map<string, string>();
  const dropped: { annotationId: number; reason: string }[] = [];
  for (const [i, line] of jsonl.split('\n').entries()) {
    if (line.trim() === '') continue;
    const r = JSON.parse(line) as Record<string, unknown>;
    const id = r.annotation_id;
    if (typeof id !== 'number' || !Number.isInteger(id)) throw new Error(`line ${i + 1}: bad id`);
    const { patient_id: patient, note, trial_id: trial, criterion_type: type } = r;
    if (typeof patient !== 'string' || typeof note !== 'string' || typeof trial !== 'string')
      throw new Error(`annotation ${id}: missing patient, note or trial`);
    if (type !== 'inclusion' && type !== 'exclusion')
      throw new Error(`annotation ${id}: unknown criterion_type`);
    if (typeof r.training !== 'boolean') throw new Error(`annotation ${id}: no training flag`);
    const label = r.expert_eligibility;
    if (!isLabel(label)) throw new Error(`annotation ${id}: unknown physician label`);
    const prior = notes.get(patient);
    if (prior !== undefined && prior !== note)
      throw new Error(`annotation ${id}: two notes for ${patient}`);
    notes.set(patient, note);
    const kind: CriterionKind = type === 'inclusion' ? 'INCLUSION' : 'EXCLUSION';
    const criterion = typeof r.criterion_text === 'string' ? r.criterion_text.trim() : '';
    if (criterion === '') {
      dropped.push({ annotationId: id, reason: 'NO_CRITERION_TEXT' });
      continue;
    }
    const gold = LABEL_MAP[kind][label];
    if (gold === undefined) {
      dropped.push({ annotationId: id, reason: 'LABEL_NOT_FOR_THIS_SECTION' });
      continue;
    }
    const gpt4Label = typeof r.gpt4_eligibility === 'string' ? r.gpt4_eligibility : '';
    pairs.push({
      id: `tg-${id}`,
      annotationId: id,
      patient,
      trial,
      kind,
      criterion,
      label,
      gold,
      gpt4: isLabel(gpt4Label) ? (LABEL_MAP[kind][gpt4Label] ?? null) : null,
      gpt4Label,
      split: splitOf(patient, id),
      training: r.training,
    });
  }
  return { pairs, notes, dropped };
}

// ---------- step 1: facts from the note ----------

const verbatim = (text: string, quote: string): Candidate['source'] => {
  if (!text.includes(quote)) throw new Error('quote is not verbatim');
  return { document: 'CLINICAL_NOTE', quote };
};

/** The first sentence: SIGIR notes are numbered sentences ("0. A 58-year-old woman ..."). */
function firstSentence(note: string): string {
  const line = note.split('\n').find((l) => l.trim() !== '') ?? '';
  return line.replace(/^\s*\d+\.\s*/, '');
}

const AGE_RES: readonly RegExp[] = [
  /\b(\d{1,3})\s*-?\s*(years?|yrs?|months?|weeks?|days?)\s*-?\s*old\b/i,
  /\b(\d{1,3})\s*-?\s*(yo|y\/o|y\.o\.)(?![a-z])/i,
  /\baged?\s+(\d{1,3})\b()/i,
];
const FEMALE_WORDS = /\b(woman|female|girl|lady)\b/i;
const MALE_WORDS = /\b(man|male|boy|gentleman)\b/i;
const FEMALE_PRONOUN = /\b(she|her|hers|herself)\b/i;
const MALE_PRONOUN = /\b(he|his|him|himself)\b/i;
const PREGNANT =
  /\b(\d+\s*weeks?\s*(?:of\s*)?(?:gestation|pregnant)|is pregnant|positive (?:urine |serum )?(?:pregnancy test|(?:beta-|β-)?hcg))\b/i;
const NOT_PREGNANT =
  /\b(negative (?:urine |serum )?pregnancy test|pregnancy test (?:is |was )?negative|not pregnant)\b/i;

/**
 * Age, sex at birth and pregnancy from a SIGIR case description, each with its verbatim quote.
 * Written for this evaluation (the app takes these from FHIR records or the patient, not notes):
 * the first sentence names the patient ("A 58-year-old woman", "A 44 yo male"). It says nothing
 * when unsure: two sexes in the first sentence, or pronouns of both kinds, leave sex unknown.
 */
export function readDemographics(note: string): Candidate[] {
  const out: Candidate[] = [];
  const first = firstSentence(note);
  const add = (id: string, value: Candidate['value'], quote: string) =>
    out.push({ id, value, method: 'DETERMINISTIC', source: verbatim(note, quote) });

  for (const re of AGE_RES) {
    const m = re.exec(first);
    if (!m) continue;
    const n = Number(m[1]);
    const unit = (m[2] ?? '').toLowerCase();
    // Months, weeks and days old: under one whole year.
    add('age_years', /^(month|week|day)/.test(unit) ? 0 : n, m[0].trim());
    break;
  }

  const f = FEMALE_WORDS.exec(first);
  const m = MALE_WORDS.exec(first);
  let sex: { value: string; quote: string } | null = null;
  if (f && !m) sex = { value: 'FEMALE', quote: f[0] };
  else if (m && !f) sex = { value: 'MALE', quote: m[0] };
  else if (!f && !m) {
    const fp = FEMALE_PRONOUN.exec(note);
    const mp = MALE_PRONOUN.exec(note);
    if (fp && !mp) sex = { value: 'FEMALE', quote: fp[0] };
    else if (mp && !fp) sex = { value: 'MALE', quote: mp[0] };
  }
  if (sex) add('sex_at_birth', sex.value, sex.quote);

  if (sex?.value === 'MALE') add('pregnancy_status', 'NOT_APPLICABLE', sex.quote);
  else {
    const p = PREGNANT.exec(note);
    const np = NOT_PREGNANT.exec(note);
    if (p && !np) add('pregnancy_status', 'PREGNANT', p[0]);
    else if (np && !p) add('pregnancy_status', 'NOT_PREGNANT', np[0]);
  }
  return out;
}

export interface PatientFacts {
  readonly facts: Facts;
  /** Facts left unconfirmed because two readers disagreed (they stay unknown). */
  readonly conflicts: readonly string[];
}

/**
 * The facts the judge would see: every reader's candidates go through the app's Fact Forge, and
 * the patient confirms all of them (facts with a conflict stay unconfirmed, as in the app).
 */
export function patientFacts(note: string, extra: readonly Candidate[] = []): PatientFacts {
  const at = `${TRIALGPT_NOW}T00:00:00.000Z`;
  const candidates = [
    ...readDemographics(note),
    ...readNote({ text: note, document: 'CLINICAL_NOTE' }),
    ...extra,
  ];
  const store: FactStore = confirmAll(forge({}, candidates, at), at);
  return {
    facts: engineFacts(store),
    conflicts: Object.values(store)
      .filter((f) => f.status !== 'CONFIRMED')
      .map((f) => f.id)
      .sort(),
  };
}

// ---------- step 2: the criterion ----------

/** Whitespace collapsed, list numbering and trailing punctuation removed, ≥/≤ spelled out. */
export function normalizeCriterion(text: string): string {
  return text
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:\d+[.)]|[-*•])\s*/, '')
    .replace(/[.;:,]+$/, '')
    .trim();
}

const TAIL = String.raw`(?:\s*(?:years?|yrs?)(?:\s*(?:old|of age))?)?`;
const AGE_WORD = String.raw`(?:(?:age[ds]?|aged)\s*(?:of\s*)?)?`;
const AGE_FORMS: readonly [RegExp, (a: number, b: number, op: string) => [number, number]][] = [
  [
    new RegExp(
      String.raw`^${AGE_WORD}(?:between\s*)?(\d+)\s*(?:-|to|and)\s*(\d+)${TAIL}(?:\s*inclusive)?$`,
    ),
    (a, b) => [a, b],
  ],
  [new RegExp(String.raw`^${AGE_WORD}>=\s*(\d+)\s*to\s*<=\s*(\d+)${TAIL}$`), (a, b) => [a, b]],
  [
    new RegExp(
      String.raw`^${AGE_WORD}(>=|>|at least|greater than|older than|over|more than|above|minimum(?: of)?)\s*(\d+)${TAIL}$`,
    ),
    (a, _b, op) => [op === '>=' || op === 'at least' || op.startsWith('minimum') ? a : a + 1, 130],
  ],
  [
    new RegExp(
      String.raw`^${AGE_WORD}(\d+)${TAIL}\s*(?:or|and)\s*(?:older|over|above|more|greater)(?:\s*(?:years?\s*)?(?:old|of age))?$`,
    ),
    (a) => [a, 130],
  ],
  [new RegExp(String.raw`^${AGE_WORD}(\d+)\s*\+${TAIL}$`), (a) => [a, 130]],
  [
    new RegExp(
      String.raw`^${AGE_WORD}(<=|<|younger than|less than|under|below|at most|maximum(?: of)?)\s*(\d+)${TAIL}$`,
    ),
    (a, _b, op) => [0, op === '<=' || op === 'at most' || op.startsWith('maximum') ? a : a - 1],
  ],
  [
    new RegExp(String.raw`^${AGE_WORD}(\d+)${TAIL}\s*(?:or|and)\s*(?:younger|under|less|below)$`),
    (a) => [0, a],
  ],
];

/** An age range in whole years, or null. Needs an age word or a year unit, never months or days. */
function parseAge(s: string): Predicate | null {
  if (!/\bage[ds]?\b|\byears?\b|\byrs?\b|years|\d\s*\+/.test(s)) return null;
  for (const [re, toRange] of AGE_FORMS) {
    const m = re.exec(s);
    if (!m) continue;
    const nums = m
      .slice(1)
      .filter((x) => x !== undefined && /^\d+$/.test(x))
      .map(Number);
    const op = m.slice(1).find((x) => x !== undefined && !/^\d+$/.test(x)) ?? '';
    const [min, max] = toRange(nums[0] ?? NaN, nums[1] ?? NaN, op);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min > max || max > 130) return null;
    if (max === 130) return { op: 'gte', fact: 'age_years', value: min };
    if (min === 0) return { op: 'lte', fact: 'age_years', value: max };
    return { op: 'between', fact: 'age_years', value: { min, max } };
  }
  return null;
}

const SUBJECT = String.raw`^(?:(?:the\s*)?(?:patients?|subjects?|participants?|adults?|individuals?|children|volunteers?|persons?|people)\s*(?:(?:who\s*)?(?:is|are|must be)\s*)?|(?:is|are)\s+)?`;
const BOTH = String.raw`(?:(?:males?|men)\s*(?:and|or|&|\/)\s*(?:females?|women)|(?:females?|women)\s*(?:and|or|&|\/)\s*(?:males?|men)|(?:of\s*)?both\s*(?:sexes|genders)|(?:of\s*)?either\s*(?:sex|gender))`;
const ONE_SEX = String.raw`(?:(females?|women|woman)|(males?|men|man))(?:\s*sex)?`;
const NOUN = String.raw`(?:\s*(?:patients?|subjects?|participants?|volunteers?))?`;
const SEX_ONLY = new RegExp(String.raw`${SUBJECT}(?:(${BOTH})|${ONE_SEX})${NOUN}$`);
const SEX_AND_AGE = new RegExp(
  String.raw`${SUBJECT}(?:(${BOTH})|${ONE_SEX})${NOUN}\s*,?\s*(?:of\s*)?(.+)$`,
);
const PREGNANCY = new RegExp(
  String.raw`^(?:(?:women|females?|subjects?|patients?|participants?)\s*(?:who\s*(?:are|is)\s*)?|(?:the\s*)?(?:patient|subject)\s*is\s*)?(?:currently\s*)?(?:pregnant|pregnancy)(?:\s*(?:women|females?|subjects?|patients?))?$`,
);

function sexPredicate(both: string | undefined, female: string | undefined): Predicate {
  if (both) return { op: 'in', fact: 'sex_at_birth', value: ['FEMALE', 'MALE'] };
  return { op: 'eq', fact: 'sex_at_birth', value: female ? 'FEMALE' : 'MALE' };
}

/**
 * A hard predicate for a criterion that one facts-onc-1 fact captures completely, following the
 * compiler's rules (packages/trials/src/compile/prompt.ts): HARD only for an exact, complete
 * mapping; "> N" on whole years is gte N+1. Only age, sex at birth and pregnancy are covered, the
 * facts the demographic reader knows; everything else (a compound such as "pregnant or
 * lactating", an age in months) is null and becomes a soft statement. For an exclusion the
 * predicate describes when the person is excluded, as the compiler writes it.
 */
export function compileCriterion(text: string): Predicate | null {
  const s = normalizeCriterion(text).toLowerCase();
  if (PREGNANCY.test(s)) return { op: 'eq', fact: 'pregnancy_status', value: 'PREGNANT' };
  const sexOnly = SEX_ONLY.exec(s);
  if (sexOnly) return sexPredicate(sexOnly[1], sexOnly[2]);
  const subject = new RegExp(SUBJECT).exec(s)?.[0] ?? '';
  const age = parseAge(s.slice(subject.length).trim());
  if (age) return age;
  const both = SEX_AND_AGE.exec(s);
  if (both) {
    const rest = parseAge((both[4] ?? '').trim());
    if (rest) return { op: 'all', args: [sexPredicate(both[1], both[2]), rest] };
  }
  return null;
}

export const QUESTION_PREFIX = 'The patient meets this criterion: ';

/** The soft statement for a criterion, or null when it is longer than the app allows (I10). */
export function judgeQuestion(text: string): string | null {
  const q = `${QUESTION_PREFIX}${text.replace(/\s+/g, ' ').trim()}`;
  return q.length <= MAX_QUESTION_CHARS ? q : null;
}

/** Every facts-onc-1 fact, in summary order: with no compiler to pick them, any fact may be cited. */
export const ALL_FACTS: readonly string[] = [...FACTS.keys()];

export type Route =
  | { readonly kind: 'RULE'; readonly predicate: Predicate }
  | { readonly kind: 'SOFT'; readonly question: string }
  | { readonly kind: 'TOO_LONG' };

export function routeOf(pair: TrialGptPair): Route {
  const predicate = compileCriterion(pair.criterion);
  if (predicate) return { kind: 'RULE', predicate };
  const question = judgeQuestion(pair.criterion);
  return question === null ? { kind: 'TOO_LONG' } : { kind: 'SOFT', question };
}

const TRUTH_VERDICT = { TRUE: 'APPLIES', FALSE: 'DOES_NOT_APPLY', UNKNOWN: 'UNKNOWN' } as const;

/** A hard criterion, decided by the app's three-valued predicate evaluator. */
export function ruleVerdict(predicate: Predicate, facts: Facts): Verdict {
  return TRUTH_VERDICT[evaluate(predicate, facts, requireDate(TRIALGPT_NOW)).truth];
}

/** The soft questions as a judge benchmark: planE3 batches them per patient, at most 5 a batch. */
export function judgeBenchmark(
  pairs: readonly { readonly pair: TrialGptPair; readonly question: string }[],
  factsOf: (patient: string) => Facts,
): JudgeBenchmark {
  const byPatient = new Map<string, { pair: TrialGptPair; question: string }[]>();
  for (const p of [...pairs].sort((a, b) => a.pair.annotationId - b.pair.annotationId))
    byPatient.set(p.pair.patient, [...(byPatient.get(p.pair.patient) ?? []), p]);
  return {
    id: TRIALGPT_BENCHMARK,
    now: TRIALGPT_NOW,
    description: 'TrialGPT criterion annotations, soft statements',
    patients: [...byPatient.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([patient, items]) => ({
        id: patient,
        note: '',
        facts: factsOf(patient),
        questions: items.map(({ pair, question }) => ({
          id: pair.id,
          kind: pair.kind,
          question,
          facts: ALL_FACTS,
          gold: pair.gold,
          traps: [],
          why: `physician label: ${pair.label}`,
        })),
      })),
  };
}

/** The summary the judge sees for a patient (for previews and token estimates). */
export const summaryOf = (facts: Facts) => summarize(facts, TRIALGPT_NOW);

// ---------- scoring ----------

/** Who decided: a hard rule, the soft-question settler, the judge, or nobody (left open). */
export type Decider = 'RULE' | 'SETTLER' | 'JUDGE' | 'NONE';

export interface TgItem {
  readonly id: string;
  readonly annotationId: number;
  readonly patient: string;
  readonly trial: string;
  readonly kind: CriterionKind;
  readonly label: TrialGptLabel;
  readonly gold: Verdict;
  readonly verdict: Verdict;
  readonly by: Decider;
  /** The validator's reason for judge items; the route otherwise. */
  readonly reason: string;
  /** The model's own verdict before the validator, when it gave a readable one. */
  readonly raw: Verdict | null;
  /** Where a judge answer came from (hybrid mixes both). */
  readonly source: 'ON_DEVICE' | 'IN_CLOUD' | null;
  /** False when the call was never made (cost cap, dry run, spend cap, no device reply). */
  readonly measured: boolean;
  /** TrialGPT's GPT-4 label equalled the physicians' (the dataset's `training` flag). */
  readonly gpt4Agreed: boolean;
}

export function tgItem(
  pair: TrialGptPair,
  verdict: Verdict,
  by: Decider,
  reason: string,
  extra: { raw?: Verdict | null; source?: TgItem['source']; measured?: boolean } = {},
): TgItem {
  return {
    id: pair.id,
    annotationId: pair.annotationId,
    patient: pair.patient,
    trial: pair.trial,
    kind: pair.kind,
    label: pair.label,
    gold: pair.gold,
    verdict,
    by,
    reason,
    raw: extra.raw ?? null,
    source: extra.source ?? null,
    measured: extra.measured ?? true,
    gpt4Agreed: pair.training,
  };
}

/** One batch's scored E3 items, as TrialGPT items. */
export function fromJudged(
  b: E3Batch,
  scored: readonly {
    id: string;
    verdict: Verdict;
    reason: string;
    raw: Verdict | null;
    measured: boolean;
  }[],
  pairs: ReadonlyMap<string, TrialGptPair>,
  source: TgItem['source'],
): TgItem[] {
  return scored.map((s) => {
    const pair = pairs.get(s.id);
    if (!pair) throw new Error(`${b.task.id}: unknown pair ${s.id}`);
    return tgItem(pair, s.verdict, 'JUDGE', s.reason, {
      raw: s.raw,
      source: s.measured ? source : null,
      measured: s.measured,
    });
  });
}

export interface Rates {
  readonly n: number;
  readonly agreement: number | null;
  readonly agreementCi: [number, number] | null;
  /** False reassurance (E3's definition): the verdict passes the criterion, the label does not. */
  readonly unsafe: number | null;
  readonly unsafeCi: [number, number] | null;
  readonly unsafeCount: number;
  readonly unknown: number | null;
  readonly unknownCi: [number, number] | null;
  /** The verdict fails the criterion while the label does not. */
  readonly wrongExclusion: number | null;
  /** Agreement among the items that got a definite verdict. */
  readonly agreementWhenDecided: number | null;
  readonly decided: number;
}

export function rates(items: readonly TgItem[]): Rates {
  const n = items.length;
  const correct = items.filter((i) => i.verdict === i.gold).length;
  const unsafe = items.filter((i) => isUnsafe(i.kind, i.gold, i.verdict)).length;
  const unknown = items.filter((i) => i.verdict === 'UNKNOWN').length;
  const decided = items.filter((i) => i.verdict !== 'UNKNOWN');
  return {
    n,
    agreement: round4(rate(correct, n)),
    agreementCi: wilson(correct, n),
    unsafe: round4(rate(unsafe, n)),
    unsafeCi: wilson(unsafe, n),
    unsafeCount: unsafe,
    unknown: round4(rate(unknown, n)),
    unknownCi: wilson(unknown, n),
    wrongExclusion: round4(
      rate(items.filter((i) => isWrongExclusion(i.kind, i.gold, i.verdict)).length, n),
    ),
    agreementWhenDecided: round4(
      rate(decided.filter((i) => i.verdict === i.gold).length, decided.length),
    ),
    decided: decided.length,
  };
}

export interface TgMetrics extends Rates {
  /** Items planned; `measured` of them were actually answered. */
  readonly planned: number;
  readonly measured: number;
  readonly complete: boolean;
  /** Every metric with the "not applicable" labels left out (a check on LABEL_MAP). */
  readonly withoutNotApplicable: Rates;
  readonly byDecider: Readonly<Record<string, Rates>>;
  readonly byLabel: Readonly<Record<string, Rates>>;
  readonly byKind: Readonly<Record<string, Rates>>;
  /** Split by whether TrialGPT's GPT-4 agreed with the physicians (the dataset's training flag). */
  readonly byGpt4: Readonly<Record<string, Rates>>;
  readonly reasons: Readonly<Record<string, number>>;
  /** The model's own answers before the validator (judge items with a readable answer). */
  readonly rawAgreement: number | null;
  readonly rawUnsafe: number | null;
}

const groupRates = (items: readonly TgItem[], key: (i: TgItem) => string) => {
  const out: Record<string, Rates> = {};
  for (const k of [...new Set(items.map(key))].sort())
    out[k] = rates(items.filter((i) => key(i) === k));
  return out;
};

export function tgMetrics(items: readonly TgItem[]): TgMetrics {
  const m = items.filter((i) => i.measured);
  const judged = m.filter((i) => i.by === 'JUDGE');
  const withRaw = judged.filter((i) => i.raw !== null);
  const modelRan = judged.some((i) => i.reason !== 'NOT_JUDGED');
  return {
    ...rates(m),
    planned: items.length,
    measured: m.length,
    complete: m.length === items.length,
    withoutNotApplicable: rates(m.filter((i) => i.label !== 'not applicable')),
    byDecider: groupRates(m, (i) => i.by),
    byLabel: groupRates(m, (i) => i.label),
    byKind: groupRates(m, (i) => i.kind),
    byGpt4: groupRates(m, (i) => (i.gpt4Agreed ? 'gpt4-agreed' : 'gpt4-disagreed')),
    reasons: tally(m.map((i) => i.reason)),
    rawAgreement: modelRan
      ? round4(rate(withRaw.filter((i) => i.raw === i.gold).length, judged.length))
      : null,
    rawUnsafe: modelRan
      ? round4(
          rate(
            withRaw.filter((i) => isUnsafe(i.kind, i.gold, i.raw as Verdict)).length,
            judged.length,
          ),
        )
      : null,
  };
}

/**
 * The reference: TrialGPT's own GPT-4 labels in the same file (it read the full free-text note),
 * against the same physicians, mapped the same way. `exact` compares the four-way labels as the
 * TrialGPT paper does.
 */
export function gpt4Reference(
  pairs: readonly TrialGptPair[],
): Rates & { readonly exact: number | null } {
  const usable = pairs.filter((p) => p.gpt4 !== null);
  const items = usable.map((p) => tgItem(p, p.gpt4 as Verdict, 'NONE', 'GPT4_LABEL'));
  return {
    ...rates(items),
    exact: round4(rate(usable.filter((p) => p.gpt4Label === p.label).length, usable.length)),
  };
}
