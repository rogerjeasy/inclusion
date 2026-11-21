// The public test explainer's prompt ("What is a CEA test?", RBC-06). It runs on a model instance
// that PREFERS THE CLOUD, so its prompt is a branded type with exactly one constructor, and that
// constructor accepts only an id from the public test table and a language code. A patient's value,
// date, report text or any other private string cannot be passed in: the type system refuses it,
// the way the judge accepts only a DeidentifiedSummary.
import { publicTest, type PublicTest } from './tests';

declare const publicPrompt: unique symbol;

/** Built from public text only (see publicTestPrompt, its only constructor). */
export type PublicTestPrompt = {
  readonly [publicPrompt]: 'public-test';
  readonly testId: string;
  readonly language: ExplainerLanguage;
  readonly text: string;
};

export const EXPLAINER_LANGUAGES = ['en', 'fr', 'es', 'de', 'it'] as const;
export type ExplainerLanguage = (typeof EXPLAINER_LANGUAGES)[number];

const LANGUAGE_NAMES: Readonly<Record<ExplainerLanguage, string>> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
};

/** Longest explanation kept from a model (characters). */
export const MAX_EXPLANATION_CHARS = 900;

/**
 * The only way to build an explainer prompt. Returns null for an id that is not in the public table,
 * so nothing outside the table can become a prompt.
 */
export function publicTestPrompt(
  testId: string,
  language: ExplainerLanguage,
): PublicTestPrompt | null {
  const test: PublicTest | undefined = publicTest(testId);
  if (!test || !EXPLAINER_LANGUAGES.includes(language)) return null;
  const text = [
    `Explain what a ${test.name} test is, in ${LANGUAGE_NAMES[language]}, for a person living with cancer.`,
    'Use plain words at a grade 6 to 8 reading level, in at most 120 words.',
    'Say what it measures and why care teams order it. This is general, public information.',
    'Do not talk about any person’s results. Do not give a prognosis, a diagnosis or treatment advice.',
    'End by saying that the care team explains what a result means for each person.',
    `Public test code: ${test.loinc[0] ?? test.id}.`,
  ].join('\n');
  return { testId: test.id, language, text } as unknown as PublicTestPrompt;
}

/** A model's explanation, cleaned: plain text, trimmed, bounded. Null when nothing usable is left. */
export function cleanExplanation(reply: string): string | null {
  const t = reply
    .replace(/```[a-z]*\n?|```/gi, '')
    .replace(/[*#_`]+/g, '')
    .replace(/\s+\n/g, '\n')
    .trim();
  if (t.length < 20) return null;
  return t.length > MAX_EXPLANATION_CHARS ? `${t.slice(0, MAX_EXPLANATION_CHARS).trimEnd()}…` : t;
}
