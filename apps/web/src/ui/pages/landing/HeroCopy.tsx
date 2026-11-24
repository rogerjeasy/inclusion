import { Link } from 'react-router-dom';
import { useT, type MessageKey } from '../../../application';
import { ButtonLink, DemoButton, Icon, LegalNotice } from '../../components';
import { PATHS } from '../../routing/paths';

const TRUST: readonly MessageKey[] = [
  'landing.trustNoSignUp',
  'landing.trustNothingUploaded',
  'landing.trustLanguages',
];

export function HeroCopy() {
  const t = useT();
  return (
    <div className="hero__copy">
      <Link to={PATHS.security} className="hero-pill">
        <span className="hero-pill__tag">{t('site.heroBadge')}</span>
        <span>{t('site.heroBadgeNote')}</span>
        <Icon name="chevron-right" />
      </Link>
      <h1 id="hero-title" className="hero-title">
        <span className="block">{t('site.heroTitleA')}</span>{' '}
        <span className="hero-title__shine block">{t('site.heroTitleB')}</span>
      </h1>
      <p className="hero__lede">{t('site.heroLede')}</p>
      <div className="hero__ctas">
        <DemoButton size="lg" />
        <ButtonLink to={PATHS.createAccount} variant="glass" size="lg">
          {t('auth.createLink')}
        </ButtonLink>
      </div>
      <ul className="hero__trust" aria-label={t('landing.pointsLabel')}>
        {TRUST.map((key) => (
          <li key={key}>
            <Icon name="circle-check" />
            {t(key)}
          </li>
        ))}
      </ul>
      <LegalNotice />
    </div>
  );
}
