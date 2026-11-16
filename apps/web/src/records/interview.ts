// Guided Fact Interview (REC-12): for people without electronic records. One question per fact, in
// an order that follows earlier answers (breast markers only for breast cancer, and so on). An
// answer is picked from a form, or typed in the person's own words and read by the on-device
// model, one question per call. The model only maps words to one value from the fact's closed
// list and must quote the words it used; it never does date arithmetic or builds lists, so date
// and list facts are form-only. Nothing is saved until the person confirms the value.
import { factDef, type FactInput } from '../domain';
import type { FactStore } from './facts';
import { coerce, squash, unfence } from './notes/lens';

export interface InterviewStep {
  readonly id: string;
  /** Asked only when earlier answers make it relevant. */
  readonly when?: (value: (id: string) => FactInput['value'] | undefined) => boolean;
}

const isBreast = (v: (id: string) => unknown) => v('primary_cancer') === 'BREAST';
const isLung = (v: (id: string) => unknown) => v('primary_cancer') === 'NSCLC';

export const INTERVIEW_STEPS: readonly InterviewStep[] = [
  { id: 'primary_cancer' },
  { id: 'age_years' },
  { id: 'sex_at_birth' },
  { id: 'pregnancy_status', when: (v) => v('sex_at_birth') !== 'MALE' },
  { id: 'stage' },
  { id: 'histology' },
  { id: 'brain_mets_status' },
  { id: 'measurable_disease' },
  { id: 'er_status', when: isBreast },
  { id: 'pr_status', when: isBreast },
  { id: 'her2_status', when: isBreast },
  { id: 'germline_brca', when: isBreast },
  { id: 'egfr_status', when: isLung },
  { id: 'alk_status', when: isLung },
  { id: 'pdl1_tps_percent', when: isLung },
  { id: 'prior_lines_metastatic' },
  { id: 'prior_therapy_classes' },
  { id: 'last_systemic_therapy_date' },
  { id: 'ecog' },
  { id: 'conditions' },
  { id: 'allergies' },
];

export interface PlannedStep {
  readonly id: string;
  /** Already confirmed: shown as known, and skipped when the interview starts. */
  readonly known: boolean;
}

/** The questions that apply now, given what is already confirmed. */
export function interviewPlan(store: FactStore): PlannedStep[] {
  const value = (id: string) => (store[id]?.status === 'CONFIRMED' ? store[id]?.value : undefined);
  return INTERVIEW_STEPS.filter((s) => !s.when || s.when(value)).map((s) => ({
    id: s.id,
    known: store[s.id]?.status === 'CONFIRMED',
  }));
}

/** Whether a fact can be answered in free text (read by the on-device model). */
export function acceptsFreeText(id: string): boolean {
  const k = factDef(id)?.kind;
  return k === 'enum' || k === 'boolean' || k === 'integer' || k === 'number';
}

export const MAX_ANSWER_CHARS = 500;

export function interviewSchema(): object {
  return {
    type: 'object',
    properties: {
      value: { type: ['string', 'number', 'boolean', 'null'] },
      quote: { type: 'string' },
    },
    required: ['value', 'quote'],
  };
}

/** Guidance for facts whose words map to values in a way a model may not know. */
const HINTS: Readonly<Record<string, string>> = {
  ecog: 'ECOG: 0 = fully active; 1 = can do light work, limited in hard activity; 2 = up and about more than half the day, cannot work; 3 = in bed or a chair more than half the day; 4 = in bed or a chair all day.',
  her2_status:
    'HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE.',
  er_status: 'ER: under 1% is NEGATIVE, 1 to 10% is LOW, over 10% is POSITIVE.',
  prior_lines_metastatic:
    'Count separate treatment plans for cancer that has spread. Return a whole number.',
  pregnancy_status: 'If pregnancy cannot apply to the person, use NOT_APPLICABLE.',
};

function allowed(id: string): string {
  const d = factDef(id);
  if (!d) return '';
  if (d.kind === 'enum') return `one of ${d.domain.join(', ')}`;
  if (d.kind === 'boolean') return 'true or false';
  const range =
    d.minimum !== null || d.maximum !== null
      ? ` from ${d.minimum ?? ''} to ${d.maximum ?? ''}`
      : '';
  return `a ${d.kind === 'integer' ? 'whole number' : 'number'}${d.unit ? ` in ${d.unit}` : ''}${range}`;
}

/** One question per call. The person's answer is the only private input. */
export function interviewPrompt(id: string, answer: string): string {
  return [
    'A person answered one question about their own health. Read only their answer.',
    `The fact is "${id}". Its value must be ${allowed(id)}.`,
    ...(HINTS[id] ? [HINTS[id]] : []),
    'If the answer does not clearly state the value, return {"value":null,"quote":""}. Do not guess.',
    'Copy the exact words from the answer that state the value into "quote".',
    '',
    'ANSWER',
    answer.slice(0, MAX_ANSWER_CHARS),
    '',
    'Return JSON: {"value":...,"quote":"..."}',
  ].join('\n');
}

export interface InterviewReading {
  readonly value: string | number | boolean;
  readonly quote: string;
}

/** Fail-closed: the value must be in the fact's domain and the quote must be in the answer. */
export function validateInterview(
  id: string,
  reply: string,
  answer: string,
): InterviewReading | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfence(reply));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { value, quote } = parsed as { value?: unknown; quote?: unknown };
  if (typeof quote !== 'string' || quote.trim() === '' || value === null || value === undefined)
    return null;
  const q = quote.trim().slice(0, 300);
  if (!squash(answer).includes(squash(q))) return null;
  const d = factDef(id);
  if (!d || !acceptsFreeText(id)) return null;
  if (d.kind === 'boolean') {
    if (value === true || value === 'true') return { value: true, quote: q };
    if (value === false || value === 'false') return { value: false, quote: q };
    return null;
  }
  if (d.kind === 'integer' || d.kind === 'number') {
    // Strictly a number: never a word the coercion would strip to digits ("unknown" -> 0, "1-2" -> 12).
    const n =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && /^\s*-?\d+(?:\.\d+)?\s*$/.test(value)
          ? Number(value)
          : NaN;
    const v = Number.isFinite(n) ? coerce(id, n) : null;
    // And the number must be in the person's own words that the model quoted.
    return typeof v === 'number' && mentionsNumber(q, v) ? { value: v, quote: q } : null;
  }
  if (q.replace(/\s/g, '').length < 3) return null;
  const v = coerce(id, value);
  return v === null ? null : { value: v, quote: q };
}

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
] as const;

/** Whether text states the number, in digits or (0–12) as an English word. */
export function mentionsNumber(text: string, n: number): boolean {
  const digits = new RegExp(`(?<![\\d.])${String(n).replace('.', '\\.')}(?![\\d]|\\.\\d)`);
  if (digits.test(text)) return true;
  const word = Number.isInteger(n) ? NUMBER_WORDS[n] : undefined;
  return word !== undefined && new RegExp(`\\b${word}\\b`, 'i').test(text);
}
