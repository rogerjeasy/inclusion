import { usePreferences, type ShowcaseTrial } from '../../../application';
import { Icon } from '../../components';
import { PhaseText } from '../../components/patient/bits';
import { Badge } from '../../components/ui/badge';
import { formatNumber } from '../../lib/format';
import { registryUrl } from '../../lib/showcase';
import { MatchStatusPill } from './MatchStatusPill';

/** One real recruiting trial, as the showcase's synthetic patient sees it. */
export function TrialCard({ trial }: { trial: ShowcaseTrial }) {
  const { t, language } = usePreferences();
  return (
    <article className="card trial-card">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="rounded-pill px-3 py-1 font-bold">
          {t(`landing.trials.${trial.condition}`)}
        </Badge>
        {trial.phase.length > 0 && (
          <Badge variant="outline" className="rounded-pill px-3 py-1 font-bold">
            <PhaseText phases={trial.phase} />
          </Badge>
        )}
        <a
          href={registryUrl(trial.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto font-mono text-xs text-muted"
          aria-label={t('landing.trials.registry', { id: trial.id })}
        >
          {trial.id}
        </a>
      </div>
      <h3 className="text-lg leading-snug">{trial.title}</h3>
      <ul className="flex list-none flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        {trial.city && (
          <li className="flex items-center gap-1.5">
            <Icon name="map-pin" />
            {trial.city}
          </li>
        )}
        {trial.distanceKm !== null && (
          <li className="flex items-center gap-1.5">
            <Icon name="route" />
            {t('common.km', { km: formatNumber(language, trial.distanceKm) })}
          </li>
        )}
      </ul>
      <div className="mt-auto pt-2">
        <MatchStatusPill trial={trial} />
      </div>
    </article>
  );
}
