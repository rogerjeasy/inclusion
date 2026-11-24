import type { MessageKey } from '../../../application';
import { PATHS } from '../../routing/paths';
import type { IconName } from '../Icon';

export interface SiteLink {
  readonly to: string;
  readonly label: MessageKey;
  readonly icon: IconName;
}

/** The header: the pages someone deciding to try Inclusion looks for, in this order. */
export const NAV_ITEMS: readonly SiteLink[] = [
  { to: PATHS.howItWorks, label: 'nav.howItWorks', icon: 'footprints' },
  { to: PATHS.features, label: 'nav.features', icon: 'sparkles' },
  { to: PATHS.explore, label: 'nav.trials', icon: 'flask' },
  { to: PATHS.audience, label: 'nav2.audience', icon: 'people' },
  { to: PATHS.pressure, label: 'nav2.pressure', icon: 'trend' },
];

/** Footer columns. Privacy and help live here, one click from every page. */
export const FOOTER_PRODUCT: readonly SiteLink[] = [
  { to: PATHS.howItWorks, label: 'nav.howItWorks', icon: 'footprints' },
  { to: PATHS.features, label: 'nav.features', icon: 'sparkles' },
  { to: PATHS.explore, label: 'nav.trials', icon: 'flask' },
  { to: PATHS.pressure, label: 'pressure.nav', icon: 'trend' },
];
export const FOOTER_TRUST: readonly SiteLink[] = [
  { to: PATHS.security, label: 'site.tour.securityTitle', icon: 'shield' },
  { to: PATHS.faq, label: 'nav.faq', icon: 'ask' },
  { to: PATHS.audience, label: 'nav2.audience', icon: 'people' },
  { to: PATHS.privacyPolicy, label: 'legal.privacyLink', icon: 'lock' },
  { to: PATHS.terms, label: 'legal.termsLink', icon: 'file' },
];
export const FOOTER_ACCOUNT: readonly SiteLink[] = [
  { to: PATHS.signIn, label: 'auth.signInLink', icon: 'user' },
  { to: PATHS.createAccount, label: 'auth.createLink', icon: 'sparkles' },
  { to: PATHS.phoneSignIn, label: 'auth.phone', icon: 'device' },
];
