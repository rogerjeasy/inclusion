import {
  LANGUAGE_NAMES,
  LANGUAGES,
  usePreferences,
  type Language,
  type MessageKey,
  type ThemePreference,
} from '../../../application';
import type { IconName } from '../Icon';

/** "Follow the device" in the language list. */
export const DEVICE = 'device';
export type LanguageOption = Language | typeof DEVICE;

/** Label and icon for each theme choice, shared by the footer switch and the header menu. */
export const THEME_OPTIONS: Record<ThemePreference, { label: MessageKey; icon: IconName }> = {
  system: { label: 'preferences.themeSystem', icon: 'monitor' },
  light: { label: 'preferences.themeLight', icon: 'sun' },
  dark: { label: 'preferences.themeDark', icon: 'moon' },
};

/** The language choices: "Device language (…)" first, then each language named in itself. */
export function useLanguageOptions(): { value: LanguageOption; label: string; lang?: Language }[] {
  const { t, deviceLanguage } = usePreferences();
  return [
    {
      value: DEVICE,
      label: t('preferences.deviceLanguage', { language: LANGUAGE_NAMES[deviceLanguage] }),
    },
    ...LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code], lang: code })),
  ];
}
