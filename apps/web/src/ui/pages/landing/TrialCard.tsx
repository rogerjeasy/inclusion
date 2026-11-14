import { usePreferences, type SampleTrial } from '../../../application';
import { Icon } from '../../components';
import { Badge } from '../../components/ui/badge';
import { pluralOf } from '../../lib/format';
import { MatchStatusPill } from './MatchStatusPill';

export function TrialCard({ trial }: { trial: SampleTrial }) {
  const { t, language } = usePreferences();
  const visits = t(
    pluralOf(language, trial.visitsPerMonth) === 'one'
      ? 'landing.trials.visitsOne'
      : 'landing.trials.visitsOther',
    { count: trial.visitsPerMonth },
  );
  return (
    <article className="card trial-card">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="rounded-pill px-3 py-1 font-bold">
          {t(`landing.trials.${trial.condition}`)}
        </Badge>
        <Badge variant="outline" className="rounded-pill px-3 py-1 font-bold">
          {t('landing.trials.phase', { phase: trial.phase })}
        </Badge>
        <span className="ml-auto font-mono text-xs text-muted">{trial.id}</span>
      </div>
      <h3 className="text-lg leading-snug">{trial.title}</h3>
      <ul className="flex list-none flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <li className="flex items-center gap-1.5">
          <Icon name="map-pin" />
          {trial.city}
        </li>
        <li className="flex items-center gap-1.5">
          <Icon name="activity" />
          {visits}
        </li>
      </ul>
      <div className="mt-auto pt-2">
        <MatchStatusPill trial={trial} />
      </div>
    </article>
  );
}
