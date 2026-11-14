import { useId } from 'react';
import { THEMES, usePreferences } from '../../application';
import { Icon } from './Icon';
import {
  DEVICE,
  THEME_OPTIONS,
  useLanguageOptions,
  type LanguageOption,
} from './preferences/options';
import { SelectField } from './SelectField';

/** Language and light/dark choices, laid out in full (footer). Both default to the device. */
export function PreferencesControls() {
  const { t, languageChoice, setLanguage, theme, setTheme } = usePreferences();
  const languageOptions = useLanguageOptions();
  const name = useId();

  return (
    <section className="cluster preferences" aria-label={t('preferences.label')}>
      <SelectField<LanguageOption>
        label={t('preferences.language')}
        value={languageChoice ?? DEVICE}
        onChange={(value) => setLanguage(value === DEVICE ? null : value)}
        options={languageOptions}
      />
      <fieldset className="field segmented">
        <legend className="field__label">{t('preferences.appearance')}</legend>
        <div className="segmented__options">
          {THEMES.map((option) => (
            <label key={option} className="segmented__option">
              <input
                type="radio"
                name={name}
                value={option}
                checked={theme === option}
                onChange={() => setTheme(option)}
              />
              <span>
                <Icon name={THEME_OPTIONS[option].icon} />
                {t(THEME_OPTIONS[option].label)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
