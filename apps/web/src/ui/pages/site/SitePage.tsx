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
  /** The page's copy group under site.pages: eyebrow, title and lede. */
  copy: 'howItWorks' | 'features' | 'explore' | 'security' | 'faq' | 'audience';
  children: ReactNode;
}) {
  const t = useT();
  const key = (k: 'eyebrow' | 'title' | 'lede') =>
    (copy === 'audience' ? `audiencePage.${k}` : `site.pages.${copy}.${k}`) as MessageKey;
  return (
    <AppShell variant="site" bleed overlay>
      <PageHero eyebrow={t(key('eyebrow'))} title={t(key('title'))} lede={t(key('lede'))} />
      {children}
    </AppShell>
  );
}
