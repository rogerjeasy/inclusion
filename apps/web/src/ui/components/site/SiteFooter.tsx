import { useT, type MessageKey } from '../../../application';
import { Brand } from '../Brand';
import { Icon, type IconName } from '../Icon';
import { PreferencesControls } from '../PreferencesControls';
import { FooterColumn } from './FooterColumn';
import { FooterDoor } from './FooterDoor';
import { LegalLinks } from './LegalLinks';
import { FOOTER_ACCOUNT, FOOTER_PRODUCT, FOOTER_TRUST } from './navItems';

const BADGES: readonly { icon: IconName; label: MessageKey }[] = [
  { icon: 'device', label: 'home3.footBadgeDevice' },
  { icon: 'key', label: 'home3.footBadgeSealed' },
  { icon: 'code', label: 'home3.footBadgeOpen' },
];

/**
 * The footer opens with the lit doorway (the last invitation), then a glass panel: the brand and
 * its promises, three link columns and the language and appearance settings, the legal line, and
 * a giant wordmark that light sweeps across. `app` drops the doorway and the link columns.
 */
export function SiteFooter({ variant }: { variant: 'site' | 'app' }) {
  const t = useT();
  const year = new Intl.DateTimeFormat(undefined, { year: 'numeric' }).format(new Date());
  const toTop = () => window.scrollTo?.({ top: 0, behavior: 'smooth' });
  return (
    <footer className="foot3">
      {variant === 'site' && <FooterDoor />}
      <div className="foot3__body">
        <div className="container">
          <div className="foot3__panel">
            <div className="foot3__brand">
              <Brand />
              <p className="foot3__made">{t('home3.footMadeFor')}</p>
              <p className="foot3__status">
                <span className="foot3__pulse" aria-hidden="true" />
                {t('home3.footStatus')}
              </p>
              <ul className="foot3__badges">
                {BADGES.map((b) => (
                  <li key={b.label}>
                    <Icon name={b.icon} />
                    {t(b.label)}
                  </li>
                ))}
              </ul>
            </div>
            {variant === 'site' && (
              <div className="foot3__cols">
                <FooterColumn title={t('footer2.product')} links={FOOTER_PRODUCT} />
                <FooterColumn title={t('footer2.trust')} links={FOOTER_TRUST} />
                <FooterColumn title={t('footer2.account')} links={FOOTER_ACCOUNT} />
              </div>
            )}
            <div className="foot3__settings">
              <p className="foot3__settings-title">
                <Icon name="languages" />
                {t('home3.footSettings')}
              </p>
              <PreferencesControls />
            </div>
          </div>
          <div className="foot3__legal">
            <p>
              {t('footer.rights', { year })} · {t('footer.license')}
            </p>
            <p className="foot3__disclaimer">{t('footer.disclaimer')}</p>
            <LegalLinks />
            <button type="button" className="foot3__top" onClick={toTop}>
              {t('footer2.backToTop')}
              <span className="foot3__top-icon">
                <Icon name="arrow-right" />
              </span>
            </button>
          </div>
        </div>
        <p className="foot3__mark" aria-hidden="true">
          {t('app.name')}
        </p>
      </div>
    </footer>
  );
}
