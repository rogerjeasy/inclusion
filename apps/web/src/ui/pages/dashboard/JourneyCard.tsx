import { Link } from 'react-router-dom';
import { usePreferences } from '../../../application';
import { Icon } from '../../components';
import type { JourneyStep } from '../../lib/dashboard';
import { cn } from '../../lib/utils';

/** The four steps as a checklist: done, next or later, each in words as well as with an icon. */
export function JourneyCard({ steps }: { steps: readonly JourneyStep[] }) {
  const { t } = usePreferences();
  return (
    <section className="card widget" aria-labelledby="journey-title">
      <header className="widget__head">
        <div>
          <h2 id="journey-title" className="widget__title">
            {t('dash.journeyTitle')}
          </h2>
          <p className="widget__lede">{t('dash.journeyLede')}</p>
        </div>
      </header>
      <ol className="steps-list">
        {steps.map((s, i) => (
          <li key={s.id} className={cn('steps-list__item', `steps-list__item--${s.status}`)}>
            <span className="steps-list__dot" aria-hidden="true">
              {s.status === 'done' ? <Icon name="check" /> : i + 1}
            </span>
            <Link to={s.to} className="steps-list__link">
              <span className="steps-list__label">{t(s.label)}</span>
              <span className="steps-list__status">
                {s.status === 'done'
                  ? t('dash.stepDone')
                  : s.status === 'current'
                    ? t('dash.stepNext')
                    : t('dash.stepLater')}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
