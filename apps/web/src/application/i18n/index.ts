import { CATALOGS } from './catalogs';
import { en } from './catalogs/en';
import { createTranslator, type Translate } from './translate';
import type { Language } from './locales';

export * from './locales';
export type { Message, MessageKey, Params, Translate, Translation } from './translate';

/** A translator for `language` over the app's catalogs. */
export const translatorFor = (language: Language): Translate =>
  createTranslator(language, CATALOGS, en);
