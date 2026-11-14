import type { ReactNode } from 'react';
import { useT } from '../../../application';
import { Brand } from '../Brand';
import { HeaderPreferences } from '../preferences/HeaderPreferences';
import { HeaderActions } from './HeaderActions';
import { MobileNav } from './MobileNav';
import { NavLinks } from './NavLinks';

/**
 * Sticky, frosted header. `site`: the public header with section links, sign-in and demo.
 * `app`: brand plus the page's own actions (e.g. sign out on the dashboard).
 */
export function SiteHeader({
  variant,
  actions,
}: {
  variant: 'site' | 'app';
  actions?: ReactNode | undefined;
}) {
  const t = useT();
  return (
    <header className="app-header">
      <div className="container app-header__inner">
        <Brand />
        {variant === 'site' && (
          <nav aria-label={t('nav.label')} className="hidden md:block">
            <NavLinks className="gap-1" />
          </nav>
        )}
        <div className="flex items-center gap-1 sm:gap-2">
          <HeaderPreferences />
          {actions ??
            (variant === 'site' && (
              <div className="hidden items-center gap-2 md:flex">
                <HeaderActions />
              </div>
            ))}
          {variant === 'site' && <MobileNav />}
        </div>
      </div>
    </header>
  );
}
