import type { ReactNode } from 'react';
import type { MessageKey } from '../../../application';
import { useT } from '../../../application';
import { AppShell } from '../../components';
import { PageHero } from '../landing/PageHero';

/** Frame of every public page: the hero band, the page's sections, then the footer’s doorway. */
export function SitePage({
  copy,
  children,
}: {
  /** The page's copy group (under site.pages, or legal for the legal pages): eyebrow, title, lede. */
  copy:
    | 'howItWorks'
    | 'features'
    | 'explore'
    | 'security'
    | 'faq'
    | 'audience'
    | 'privacyPolicy'
    | 'terms';
  children: ReactNode;
}) {
  const t = useT();
  const group =
    copy === 'audience'
      ? 'audiencePage'
      : copy === 'privacyPolicy'
        ? 'legal.privacy'
        : copy === 'terms'
          ? 'legal.terms'
          : `site.pages.${copy}`;
  const key = (k: 'eyebrow' | 'title' | 'lede') => `${group}.${k}` as MessageKey;
  return (
    <AppShell variant="site" bleed overlay>
      <PageHero eyebrow={t(key('eyebrow'))} title={t(key('title'))} lede={t(key('lede'))} />
      {children}
    </AppShell>
  );
}
