import type { ReactNode } from 'react';
import { useT } from '../../application';
import { SiteFooter } from './site/SiteFooter';
import { SiteHeader } from './site/SiteHeader';

const MAIN_ID = 'main';

/**
 * Page frame shared by every screen. `site` (public pages): section navigation, sign-in and demo
 * in the header, link columns in the footer. `app` (signed-in pages): brand, page actions,
 * preferences. `bleed` lets a page lay out its own full-width sections.
 */
export function AppShell({
  actions,
  variant = 'app',
  bleed = false,
  children,
}: {
  actions?: ReactNode;
  variant?: 'site' | 'app';
  bleed?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <>
      <a className="skip-link" href={`#${MAIN_ID}`}>
        {t('app.skip')}
      </a>
      <SiteHeader variant={variant} actions={actions} />
      <main id={MAIN_ID} tabIndex={-1} className={bleed ? 'app-main--bleed' : 'app-main container'}>
        {children}
      </main>
      <SiteFooter variant={variant} />
    </>
  );
}
