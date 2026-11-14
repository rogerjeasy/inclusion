import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBrowserPreferences, THEME_STORAGE_KEY } from './browserPreferences';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('browser preferences', () => {
  it('follows the device by default', () => {
    expect(createBrowserPreferences().read()).toEqual({ language: null, theme: 'system' });
  });

  it('keeps a choice across visits and ignores corrupted values', () => {
    createBrowserPreferences().write({ language: 'de', theme: 'dark' });
    expect(createBrowserPreferences().read()).toEqual({ language: 'de', theme: 'dark' });
    localStorage.setItem('inclusion.language', 'xx');
    localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    expect(createBrowserPreferences().read()).toEqual({ language: null, theme: 'system' });
  });

  it('stores nothing when following the device', () => {
    createBrowserPreferences().write({ language: null, theme: 'system' });
    expect(localStorage.length).toBe(0);
  });

  it('sets the page language and theme', () => {
    const prefs = createBrowserPreferences();
    prefs.apply('fr', 'dark');
    expect(document.documentElement.lang).toBe('fr');
    expect(document.documentElement.dataset.theme).toBe('dark');
    prefs.apply('fr', 'system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('shares its theme key with the no-flash script in index.html', () => {
    const html = readFileSync(resolve(__dirname, '../../../index.html'), 'utf8');
    expect(html).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
  });
});
