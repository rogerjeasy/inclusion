import type { ReactNode } from 'react';
import { useT } from '../../../application';
import { useScrolled } from '../../hooks/useScrolled';
import { cn } from '../../lib/utils';
import { Brand } from '../Brand';
import { HeaderPreferences } from '../preferences/HeaderPreferences';
import { HeaderActions } from './HeaderActions';
import { MobileNav } from './MobileNav';
import { NavLinks } from './NavLinks';

/**
 * Sticky, frosted header that tightens once the page scrolls. `site`: the public header with page
 * links, sign-in and demo. `app`: brand plus the page's own actions.
 */
export function SiteHeader({
  variant,
  actions,
  overlay = false,
}: {
  variant: 'site' | 'app';
  actions?: ReactNode | undefined;
  overlay?: boolean;
}) {
  const t = useT();
  const scrolled = useScrolled();
  return (
    <header
      className={cn(
        'app-header',
        scrolled && 'app-header--scrolled',
        overlay && !scrolled && 'app-header--clear',
      )}
    >
      <div className="container app-header__inner">
        <Brand />
        {variant === 'site' && (
          <nav aria-label={t('nav.label')} className="site-nav hidden md:block">
            <NavLinks className="site-nav__list" />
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
