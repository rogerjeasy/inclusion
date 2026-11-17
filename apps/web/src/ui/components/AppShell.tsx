import type { ReactNode } from 'react';
import { useT } from '../../application';
import { useScrollToTop } from '../hooks/useScrollToTop';
import { SiteFooter } from './site/SiteFooter';
import { SiteHeader } from './site/SiteHeader';

export const MAIN_ID = 'main';

/**
 * Page frame for public and sign-in screens. `site` (public pages): page navigation, sign-in and
 * demo in the header, link columns in the footer. `app`: brand, page actions, preferences.
 * `bleed` lets a page lay out its own full-width sections. Signed-in screens use WorkspaceLayout.
 */
export function AppShell({
  actions,
  variant = 'app',
  bleed = false,
  overlay = false,
  children,
}: {
  actions?: ReactNode;
  variant?: 'site' | 'app';
  bleed?: boolean;
  /** The page opens on a night-sky hero: the header starts clear over it, then frosts. */
  overlay?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  useScrollToTop();
  return (
    <>
      <a className="skip-link" href={`#${MAIN_ID}`}>
        {t('app.skip')}
      </a>
      <SiteHeader variant={variant} actions={actions} overlay={overlay} />
      <main id={MAIN_ID} tabIndex={-1} className={bleed ? 'app-main--bleed' : 'app-main container'}>
        {children}
      </main>
      <SiteFooter variant={variant} />
    </>
  );
}
