import { THEMES, usePreferences, type ThemePreference } from '../../../application';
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
import { THEME_OPTIONS } from './options';

/** Compact appearance picker for the header: shows the current choice's icon. */
export function ThemeMenu() {
  const { t, theme, setTheme } = usePreferences();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className="btn btn--ghost min-w-11 gap-1.5 px-2 sm:px-3"
        aria-label={t('preferences.themeMenu', { theme: t(THEME_OPTIONS[theme].label) })}
      >
        <Icon name={THEME_OPTIONS[theme].icon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-56 rounded-md border-border bg-surface p-1.5 text-text shadow-lg"
      >
        <DropdownMenuLabel className="px-3 py-2 text-xs font-bold tracking-wider text-muted uppercase">
          {t('preferences.appearance')}
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border" />
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => setTheme(value as ThemePreference)}
        >
          {THEMES.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              className="min-h-11 cursor-pointer rounded-sm pr-3 text-base"
            >
              <Icon name={THEME_OPTIONS[option].icon} className="text-muted" />
              {t(THEME_OPTIONS[option].label)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
