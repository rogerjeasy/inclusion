// Language and theme for the whole app. Defaults follow the device; a choice is kept per device.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { resolveLanguage, translatorFor, type Language, type Translate } from '../i18n';
import type { PreferencesPort, StoredPreferences, ThemePreference } from './types';

interface PreferencesState {
  /** The language in use: the person's choice, or the device's. */
  language: Language;
  /** The person's explicit choice, or null when following the device. */
  languageChoice: Language | null;
  /** What "Device language" resolves to on this device. */
  deviceLanguage: Language;
  theme: ThemePreference;
  setLanguage(language: Language | null): void;
  setTheme(theme: ThemePreference): void;
  t: Translate;
}

const PreferencesContext = createContext<PreferencesState | null>(null);

export function PreferencesProvider({
  preferences,
  onLanguageChange,
  children,
}: {
  preferences: PreferencesPort;
  /** Called with the language in use, e.g. so sign-in emails and SMS use it too. */
  onLanguageChange?: (language: Language) => void;
  children: ReactNode;
}) {
  const [stored, setStored] = useState<StoredPreferences>(() => preferences.read());
  const deviceLanguage = useMemo(
    () => resolveLanguage(preferences.systemLanguages()),
    [preferences],
  );
  const language = stored.language ?? deviceLanguage;

  useEffect(() => {
    preferences.apply(language, stored.theme);
    onLanguageChange?.(language);
  }, [preferences, language, stored.theme, onLanguageChange]);

  const value = useMemo<PreferencesState>(() => {
    const update = (patch: Partial<StoredPreferences>) => {
      const next = { ...stored, ...patch };
      preferences.write(next);
      setStored(next);
    };
    return {
      language,
      languageChoice: stored.language,
      deviceLanguage,
      theme: stored.theme,
      setLanguage: (choice) => update({ language: choice }),
      setTheme: (theme) => update({ theme }),
      t: translatorFor(language),
    };
  }, [preferences, stored, language, deviceLanguage]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesState {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside <PreferencesProvider>.');
  return value;
}

/** The translator for the language in use. */
export const useT = (): Translate => usePreferences().t;
