import { LANGUAGE_NAMES, usePreferences } from '../../../application';
import { Icon } from '../Icon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { DEVICE, useLanguageOptions, type LanguageOption } from './options';

/** Compact language picker for the header: a globe and the current language code. */
export function LanguageMenu() {
  const { t, language, languageChoice, setLanguage } = usePreferences();
  const options = useLanguageOptions();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className="btn btn--ghost min-w-11 gap-1.5 px-2 sm:px-3"
        aria-label={t('preferences.languageMenu', { language: LANGUAGE_NAMES[language] })}
      >
        <Icon name="globe" />
        <span className="hidden font-bold uppercase sm:inline" aria-hidden="true">
          {language}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-56 rounded-md border-border bg-surface p-1.5 text-text shadow-lg"
      >
        <DropdownMenuLabel className="px-3 py-2 text-xs font-bold tracking-wider text-muted uppercase">
          {t('preferences.language')}
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border" />
        <DropdownMenuRadioGroup
          value={languageChoice ?? DEVICE}
          onValueChange={(value) =>
            setLanguage(value === DEVICE ? null : (value as Exclude<LanguageOption, 'device'>))
          }
        >
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              {...(option.lang ? { lang: option.lang } : {})}
              className="min-h-11 cursor-pointer rounded-sm pr-3 text-base"
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
