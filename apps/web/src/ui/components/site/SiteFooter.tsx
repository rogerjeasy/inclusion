import { Link } from 'react-router-dom';
import { useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Brand } from '../Brand';
import { Icon } from '../Icon';
import { PreferencesControls } from '../PreferencesControls';
import { FooterColumn } from './FooterColumn';
import { NAV_ITEMS } from './navItems';
import { SectionLink } from './SectionLink';

/** Footer. `site`: brand, link columns, preferences and the legal line. `app`: brand and preferences. */
export function SiteFooter({ variant }: { variant: 'site' | 'app' }) {
  const t = useT();
  const year = new Intl.DateTimeFormat(undefined, { year: 'numeric' }).format(new Date());
  return (
    <footer className="app-footer">
      <div className="container flex flex-col gap-8">
        <div className="grid gap-8 md:grid-cols-[1.4fr_1fr_1fr_2fr]">
          <div className="flex flex-col gap-3">
            <Brand />
            <p className="muted text-sm">{t('app.tagline')}</p>
            <p className="fine-print">
              <Icon name="lock" />
              {t('landing.heroNote')}
            </p>
          </div>
          {variant === 'site' && (
            <>
              <FooterColumn title={t('footer.product')}>
                {NAV_ITEMS.map((item) => (
                  <li key={item.section}>
                    <SectionLink section={item.section} className="footer-link">
                      {t(item.label)}
                    </SectionLink>
                  </li>
                ))}
                <li>
                  <Link to={PATHS.pressure} className="footer-link">
                    {t('pressure.nav')}
                  </Link>
                </li>
              </FooterColumn>
              <FooterColumn title={t('footer.account')}>
                <li>
                  <Link to={PATHS.signIn} className="footer-link">
                    {t('auth.signInLink')}
                  </Link>
                </li>
                <li>
                  <Link to={PATHS.createAccount} className="footer-link">
                    {t('auth.createLink')}
                  </Link>
                </li>
                <li>
                  <Link to={PATHS.phoneSignIn} className="footer-link">
                    {t('auth.phone')}
                  </Link>
                </li>
              </FooterColumn>
            </>
          )}
          <div className={variant === 'site' ? '' : 'md:col-span-3'}>
            <PreferencesControls />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-border pt-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            {t('footer.rights', { year })} · {t('footer.license')}
          </p>
          <p className="max-w-[46ch] sm:text-right">{t('footer.disclaimer')}</p>
        </div>
      </div>
    </footer>
  );
}
