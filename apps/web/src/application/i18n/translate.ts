// A small typed translator: keys are checked at compile time against the English catalog.
import type { Catalog } from './catalogs/en';
import type { Language } from './locales';

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };

/** A translation: any subset of the English catalog's keys. Missing keys fall back to English. */
export type Translation = DeepPartial<Catalog>;

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every valid message key, such as "auth.signInTitle" or "errors.network". */
export type MessageKey = Leaves<Catalog>;
export type Params = Readonly<Record<string, string | number>>;

/** A message to show later: a key, optionally with values for its {placeholders}. */
export type Message = MessageKey | { readonly key: MessageKey; readonly params: Params };

export type Translate = (message: Message, params?: Params) => string;

function lookup(catalog: unknown, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

const fill = (template: string, params: Params = {}): string =>
  template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );

/** Translates into `language`, falling back to English key by key. */
export function createTranslator(
  language: Language,
  catalogs: Readonly<Record<Language, Translation>>,
  english: Catalog,
): Translate {
  return (message, params) => {
    const key = typeof message === 'string' ? message : message.key;
    const values = typeof message === 'string' ? params : message.params;
    const template = lookup(catalogs[language], key) ?? lookup(english, key) ?? key;
    return fill(template, values);
  };
}
