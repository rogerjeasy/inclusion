import { en } from './catalogs/en';
import { CATALOGS } from './catalogs';
import { createTranslator } from './translate';
import { LANGUAGES, resolveLanguage } from './locales';

describe('resolveLanguage', () => {
  it('matches on the primary subtag', () => {
    expect(resolveLanguage(['fr-CH', 'en-US'])).toBe('fr');
    expect(resolveLanguage(['de_DE'])).toBe('de');
  });
  it('skips unsupported languages', () => {
    expect(resolveLanguage(['pt-BR', 'it-IT'])).toBe('it');
  });
  it('falls back to English', () => {
    expect(resolveLanguage(['ja-JP'])).toBe('en');
    expect(resolveLanguage([])).toBe('en');
  });
});

describe('translator', () => {
  const catalogs = { ...CATALOGS, fr: { auth: { signInTitle: 'Se connecter' } } };

  it('uses the language’s own text when it has it', () => {
    expect(createTranslator('fr', catalogs, en)('auth.signInTitle')).toBe('Se connecter');
  });
  it('falls back to English, key by key', () => {
    expect(createTranslator('fr', catalogs, en)('auth.signOut')).toBe('Sign out');
  });
  it('fills placeholders from params or from a message object', () => {
    const t = createTranslator('en', CATALOGS, en);
    expect(t('dashboard.welcomeName', { name: 'Rosa' })).toBe('Welcome, Rosa');
    expect(t({ key: 'validation.passwordLength', params: { min: 8 } })).toMatch(/at least 8/);
  });
  it('leaves an unfilled placeholder visible rather than blank', () => {
    expect(createTranslator('en', CATALOGS, en)('dashboard.welcomeName')).toBe('Welcome, {name}');
  });
});

describe('catalogs', () => {
  it('has one for every supported language', () => {
    expect(Object.keys(CATALOGS).sort()).toEqual([...LANGUAGES].sort());
  });

  // Translations may be partial, but must not invent keys or drop placeholders.
  const keys = (node: object, prefix = ''): string[] =>
    Object.entries(node).flatMap(([k, v]) =>
      typeof v === 'string' ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`),
    );
  const english = new Set(keys(en));
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  const lookup = (node: object, key: string) =>
    key.split('.').reduce<unknown>((n, p) => (n as Record<string, unknown>)?.[p], node) as string;

  for (const [language, catalog] of Object.entries(CATALOGS)) {
    it(`${language}: only known keys, with the same placeholders`, () => {
      for (const key of keys(catalog)) {
        expect(english.has(key), `${language} has unknown key ${key}`).toBe(true);
        expect(placeholders(lookup(catalog, key))).toBe(placeholders(lookup(en, key)));
      }
    });
    it(`${language}: translates every English key`, () => {
      const translated = new Set(keys(catalog));
      expect([...english].filter((k) => !translated.has(k))).toEqual([]);
    });
  }
});
