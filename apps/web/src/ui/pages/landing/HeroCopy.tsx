import { useT, type MessageKey } from '../../../application';
import { ButtonLink, DemoButton, Icon } from '../../components';
import { PATHS } from '../../routing/paths';

const TRUST: readonly MessageKey[] = [
  'landing.trustNoSignUp',
  'landing.trustNothingUploaded',
  'landing.trustLanguages',
];

export function HeroCopy() {
  const t = useT();
  return (
    <div className="page flex flex-col items-start gap-6">
      <p className="hero-pill">
        <span className="hero-pill__tag">{t('landing.pill')}</span>
        <span className="hidden sm:inline">{t('landing.pillNote')}</span>
      </p>
      <h1 id="hero-title" className="hero-title">
        <span className="block">{t('landing.titleCloud')}</span>{' '}
        <span className="block">
          <span className="highlight">{t('landing.titleDevice')}</span>
        </span>
      </h1>
      <p className="lede max-w-xl">{t('landing.lede')}</p>
      <div className="cluster gap-3">
        <DemoButton size="lg" />
        <ButtonLink to={PATHS.createAccount} variant="secondary" size="lg">
          {t('auth.createLink')}
        </ButtonLink>
      </div>
      <ul
        className="flex list-none flex-wrap gap-x-5 gap-y-2"
        aria-label={t('landing.pointsLabel')}
      >
        {TRUST.map((key) => (
          <li key={key} className="fine-print">
            <Icon name="circle-check" />
            {t(key)}
          </li>
        ))}
      </ul>
    </div>
  );
}
