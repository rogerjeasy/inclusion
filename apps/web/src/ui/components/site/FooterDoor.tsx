import { isActive, useSession, useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { ButtonLink } from '../Button';
import { DemoButton } from '../DemoButton';
import { Icon } from '../Icon';

/**
 * The last invitation, drawn as the brand's threshold: a doorway lit from within, someone stepping
 * through, light pooling on the floor. Someone already signed in is offered their workspace.
 */
export function FooterDoor() {
  const t = useT();
  const session = useSession();
  return (
    <section className="door3" aria-labelledby="door-title">
      <div className="door3__scene" aria-hidden="true">
        <span className="door3__halo" />
        <span className="door3__arch">
          <span className="door3__rays" />
          <span className="door3__figure" />
        </span>
        <span className="door3__floor" />
      </div>
      <div className="container door3__copy">
        <span className="eyebrow">{t('landing.ctaEyebrow')}</span>
        <h2 id="door-title" className="door3__title">
          {t('landing.ctaTitle')}
        </h2>
        <p className="door3__body">{t('home3.footDoorNote')}</p>
        <div className="door3__actions">
          {isActive(session) ? (
            <ButtonLink to={PATHS.dashboard} variant="accent" size="lg">
              {t('site.openDashboard')}
              <Icon name="arrow-right" className="icon--end" />
            </ButtonLink>
          ) : (
            <>
              <DemoButton label="landing.ctaButton" variant="accent" size="lg" />
              <ButtonLink to={PATHS.createAccount} variant="glass" size="lg">
                {t('auth.createLink')}
              </ButtonLink>
            </>
          )}
        </div>
        <p className="door3__trust">
          <Icon name="lock" />
          {t('home2.ctaTrust')}
        </p>
      </div>
    </section>
  );
}
