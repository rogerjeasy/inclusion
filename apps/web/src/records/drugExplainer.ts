// The public drug explainer's prompt ("What is capecitabine?", Visit Loop; data-class mode map:
// "public, interactive"). It runs on the same cloud-preferring model instance as the public test
// explainer (infra/model/explainer.ts), so its prompt is a branded type with exactly one
// constructor, and that constructor accepts only a drug's canonical name from the bundled RxNorm
// table (records/drugs.ts) and a language code. A dose, a date, a note or any other private string
// cannot become a prompt: anything that is not exactly a table name returns null.
// Conformance: packages/conformance/visits/drug-explainer.json.
import type { ExplainerLanguage, PublicTestPrompt } from '../domain';
import { DRUGS, primaryClass, type DrugEntry } from './drugs';

declare const publicDrugBrand: unique symbol;

/** Built from the public RxNorm table only (see publicDrugPrompt, its only constructor). */
export type PublicDrugPrompt = {
  readonly [publicDrugBrand]: 'public-drug';
  /** The RxNorm ingredient name, lower case. */
  readonly drug: string;
  /** The most specific class, for the built-in glossary when no model answers. */
  readonly therapyClass: string;
  readonly language: ExplainerLanguage;
  readonly text: string;
};

/** Every prompt the cloud-preferring explainer accepts: public text only, by construction. */
export type PublicPrompt = PublicTestPrompt | PublicDrugPrompt;

export const isDrugPrompt = (p: PublicPrompt): p is PublicDrugPrompt => 'drug' in p;

const LANGUAGE_NAMES: Readonly<Record<ExplainerLanguage, string>> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
};

const BY_NAME: ReadonlyMap<string, DrugEntry> = new Map(DRUGS.map((e) => [e.name, e]));

/** The table entry for a canonical drug name (exact, lower case), or undefined. */
export const publicDrug = (name: string): DrugEntry | undefined => BY_NAME.get(name);

/**
 * The only way to build a drug explainer prompt. Null for anything that is not exactly a drug name
 * in the bundled table, or a language the app does not speak.
 */
export function publicDrugPrompt(name: string, language: string): PublicDrugPrompt | null {
  const e = publicDrug(name);
  if (!e || !(language in LANGUAGE_NAMES)) return null;
  const lang = language as ExplainerLanguage;
  const text = [
    `Explain what the medicine ${e.name} is, in ${LANGUAGE_NAMES[lang]}, for a person living with cancer.`,
    'Use plain words at a grade 6 to 8 reading level, in at most 120 words.',
    'Say what kind of medicine it is and how it generally works. This is general, public information.',
    'Do not talk about any person’s treatment. Do not give doses, a prognosis or treatment advice.',
    'End by saying that the care team explains what a medicine means for each person.',
    `Public drug classes: ${e.classes.join(', ')}.${e.rxcui ? ` RxNorm ingredient: ${e.rxcui}.` : ''}`,
  ].join('\n');
  return {
    drug: e.name,
    therapyClass: primaryClass(e),
    language: lang,
    text,
  } as unknown as PublicDrugPrompt;
}
