import type { Language } from '../i18n';

export const THEMES = ['system', 'light', 'dark'] as const;
/** `system` follows the device's light or dark setting. */
export type ThemePreference = (typeof THEMES)[number];

export const isThemePreference = (value: unknown): value is ThemePreference =>
  typeof value === 'string' && (THEMES as readonly string[]).includes(value);

/** What the person chose. `language: null` means "follow the device". */
export interface StoredPreferences {
  language: Language | null;
  theme: ThemePreference;
}

/** Device storage, device defaults, and applying the choice to the page. Implemented in src/infra. */
export interface PreferencesPort {
  read(): StoredPreferences;
  write(preferences: StoredPreferences): void;
  /** The device's preferred languages, most preferred first (BCP 47 tags). */
  systemLanguages(): readonly string[];
  /** Sets the document language and colour theme. */
  apply(language: Language, theme: ThemePreference): void;
}
