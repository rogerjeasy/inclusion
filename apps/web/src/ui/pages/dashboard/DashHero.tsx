import { usePreferences } from '../../../application';
import { ButtonLink, Icon } from '../../components';
import { greetingKey, journeyProgress, type JourneyStep } from '../../lib/dashboard';
import { ProgressRing } from './ProgressRing';

/** The dashboard's opening card: greeting, whose workspace, when trials were last checked, progress. */
export function DashHero({
  title,
  synthetic,
  lastScreened,
  steps,
}: {
  title: string;
  synthetic: boolean;
  lastScreened: string | null;
  steps: readonly JourneyStep[];
}) {
  const { t, language } = usePreferences();
  const now = new Date();
  const today = new Intl.DateTimeFormat(language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
  const next = steps.find((s) => s.status === 'current');
  const progress = journeyProgress(steps);
  const pct = new Intl.NumberFormat(language, { style: 'percent' }).format(progress);
  return (
    <section className="dash-hero" aria-labelledby="dash-title">
      <div className="dash-hero__sky" aria-hidden="true">
        <span />
        <span />
      </div>
      <div className="dash-hero__copy">
        <p className="dash-hero__eyebrow">
          {t(greetingKey(now.getHours()))} · {today}
        </p>
        <h1 id="dash-title" className="dash-hero__title">
          {title}
        </h1>
        <p className="dash-hero__lede">{t('dash.heroLede')}</p>
        <ul className="dash-hero__meta">
          {synthetic && (
            <li>
              <Icon name="sparkles" />
              {t('common.synthetic')}
            </li>
          )}
          <li>
            <Icon name="history" />
            {lastScreened
              ? t('dash.lastScreened', { when: lastScreened })
              : t('dash.neverScreened')}
          </li>
          <li>
            <Icon name="lock" />
            {t('shell.privateNote')}
          </li>
        </ul>
        {next && (
          <div className="cluster">
            <ButtonLink to={next.to} variant="accent">
              {t(next.label)}
              <Icon name="arrow-right" className="icon--end" />
            </ButtonLink>
          </div>
        )}
      </div>
      <div className="dash-hero__ring">
        <ProgressRing value={progress} label={t('dash.journeyPercent', { percent: pct })} />
        <span className="dash-hero__ring-label">{t('dash.journeyTitle')}</span>
      </div>
    </section>
  );
}
