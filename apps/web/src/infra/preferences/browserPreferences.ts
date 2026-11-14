// Browser implementation of PreferencesPort: localStorage, navigator.languages, <html> attributes.
import {
  isLanguage,
  isThemePreference,
  type PreferencesPort,
  type StoredPreferences,
} from '../../application';

/** Also read by the inline script in index.html, which applies the theme before first paint. */
export const THEME_STORAGE_KEY = 'inclusion.theme';
const LANGUAGE_STORAGE_KEY = 'inclusion.language';

function get(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private window): fall back to the device defaults
  }
}

function put(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
}

export function createBrowserPreferences(): PreferencesPort {
  return {
    read(): StoredPreferences {
      const language = get(LANGUAGE_STORAGE_KEY);
      const theme = get(THEME_STORAGE_KEY);
      return {
        language: isLanguage(language) ? language : null,
        theme: isThemePreference(theme) ? theme : 'system',
      };
    },
    write({ language, theme }) {
      put(LANGUAGE_STORAGE_KEY, language);
      put(THEME_STORAGE_KEY, theme === 'system' ? null : theme);
    },
    systemLanguages: () =>
      navigator.languages?.length ? navigator.languages : [navigator.language],
    apply(language, theme) {
      const root = document.documentElement;
      root.lang = language;
      if (theme === 'system') root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', theme);
    },
  };
}
