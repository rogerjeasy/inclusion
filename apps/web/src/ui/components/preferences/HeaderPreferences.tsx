import { LanguageMenu } from './LanguageMenu';
import { ThemeMenu } from './ThemeMenu';

/** Language and appearance, side by side in the header. */
export function HeaderPreferences() {
  return (
    <div className="flex items-center">
      <LanguageMenu />
      <ThemeMenu />
    </div>
  );
}
