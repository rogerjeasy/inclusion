import { usePreferences, type SampleTrial } from '../../../application';
import { Icon } from '../../components';
import { formatDate, pluralOf } from '../../lib/format';
import { cn } from '../../lib/utils';

/** How a trial relates to the patient, in words and an icon (never colour alone). */
export function MatchStatusPill({ trial }: { trial: SampleTrial }) {
  const { t, language } = usePreferences();
  const facts = trial.factsAway ?? 1;
  const view = {
    possible: {
      icon: 'circle-check',
      tone: 'match-pill--possible',
      text: t('landing.trials.statusPossible'),
    },
    unknown: {
      icon: 'circle-dashed',
      tone: 'match-pill--unknown',
      text: t(
        pluralOf(language, facts) === 'one'
          ? 'landing.trials.statusUnknownOne'
          : 'landing.trials.statusUnknownOther',
        { count: facts },
      ),
    },
    later: {
      icon: 'calendar',
      tone: 'match-pill--later',
      text: t('landing.trials.statusLater', {
        date: trial.opensOn ? formatDate(language, trial.opensOn) : '',
      }),
    },
  } as const;
  const { icon, tone, text } = view[trial.status];
  return (
    <span className={cn('match-pill', tone)}>
      <Icon name={icon} />
      {text}
    </span>
  );
}
