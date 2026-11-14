import {
  LANGUAGE_NAMES,
  LANGUAGES,
  usePreferences,
  type Language,
  type ThemePreference,
} from '../../application';
import { SelectField } from './SelectField';

const DEVICE = 'device';

/** Language and light/dark choices. Both default to the device's settings. */
export function PreferencesControls() {
  const { t, languageChoice, deviceLanguage, setLanguage, theme, setTheme } = usePreferences();

  return (
    <section className="cluster preferences" aria-label={t('preferences.label')}>
      <SelectField<Language | typeof DEVICE>
        label={t('preferences.language')}
        value={languageChoice ?? DEVICE}
        onChange={(value) => setLanguage(value === DEVICE ? null : value)}
        options={[
          {
            value: DEVICE,
            label: t('preferences.deviceLanguage', { language: LANGUAGE_NAMES[deviceLanguage] }),
          },
          ...LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] })),
        ]}
      />
      <SelectField<ThemePreference>
        label={t('preferences.appearance')}
        value={theme}
        onChange={setTheme}
        options={[
          { value: 'system', label: t('preferences.themeSystem') },
          { value: 'light', label: t('preferences.themeLight') },
          { value: 'dark', label: t('preferences.themeDark') },
        ]}
      />
    </section>
  );
}
