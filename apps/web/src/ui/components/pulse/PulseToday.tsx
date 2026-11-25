// Today's Daily Pulse on the Today page: the triage once today's check-in is saved, else a short
// card that opens the check-in.
import { usePreferences, usePulse } from '../../../application';
import { formatDate } from '../../lib/format';
import { PATHS } from '../../routing/paths';
import { ButtonLink } from '../Button';
import { Icon } from '../Icon';
import { TriageCard } from './TriageCard';

/** Today's triage, with when it was saved and the way back to Daily Pulse. Null until checked in. */
export function PulseTodayResult() {
  const { t, language } = usePreferences();
  const { ready, result, todayCheckIn, clinic, program, activityDays } = usePulse();
  if (!ready || !result || !todayCheckIn) return null;
  const time = formatDate(language, todayCheckIn.at, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return (
    <div className="stack stack--sm">
      <TriageCard result={result} clinic={clinic} program={program} activityDays={activityDays} />
      <div className="cluster cluster--sm">
        <span className="fine-print muted">{t('pulse.result.savedAt', { time })}</span>
        <ButtonLink to={PATHS.pulse} variant="ghost">
          {t('pulse.dashboard.openPage')}
          <Icon name="arrow-right" className="icon--end" />
        </ButtonLink>
      </div>
    </div>
  );
}

/** The check-in prompt, shown until today's check-in is saved. */
export function PulseTodayCard() {
  const { t } = usePreferences();
  const { ready, todayCheckIn } = usePulse();
  if (!ready || todayCheckIn !== undefined) return null;
  return (
    <section className="card stack stack--sm" aria-labelledby="pulse-today-title">
      <h2 id="pulse-today-title" className="title-md cluster cluster--sm">
        <Icon name="activity" />
        {t('pulse.dashboard.title')}
      </h2>
      <p>{t('pulse.dashboard.due')}</p>
      <div>
        <ButtonLink to={PATHS.pulse}>{t('pulse.dashboard.open')}</ButtonLink>
      </div>
    </section>
  );
}
