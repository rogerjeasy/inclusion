import { useT } from '../../../application';
import { ButtonLink, DemoButton, ThresholdScene } from '../../components';
import { PATHS } from '../../routing/paths';

export function FinalCtaSection() {
  const t = useT();
  return (
    <section aria-labelledby="cta-title" className="section pt-0">
      <div className="container">
        <div className="cta-card reveal">
          <ThresholdScene size="sm" />
          <div className="flex flex-col items-center gap-5 text-center md:items-start md:text-left">
            <span className="eyebrow">{t('landing.ctaEyebrow')}</span>
            <h2 id="cta-title" className="text-3xl">
              {t('landing.ctaTitle')}
            </h2>
            <p className="lede">{t('landing.ctaBody')}</p>
            <div className="cluster justify-center md:justify-start">
              <DemoButton label="landing.ctaButton" variant="primary" size="lg" />
              <ButtonLink to={PATHS.createAccount} variant="secondary" size="lg">
                {t('auth.createLink')}
              </ButtonLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
