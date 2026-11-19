// Small illustrations for the feature tiles. Decorative; the tile's text carries the meaning.
import { usePreferences, useShowcase, type Showcase } from '../../../application';
import { Icon } from '../../components';
import { factLabel } from '../../lib/facts';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';

const readyData = (state: ReturnType<typeof useShowcase>): Showcase | null =>
  state.status === 'ready' ? state.data : null;

export function EvidenceVisual() {
  const evidence = readyData(useShowcase())?.evidence;
  if (!evidence) return null;
  return (
    <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
      <p className="evidence-quote">
        <Icon name="quote" className="text-accent-text" />
        <mark>{evidence.quote}</mark>
      </p>
      <Icon name="arrow-right" className="hidden shrink-0 text-muted sm:block" />
      <span className="match-pill match-pill--possible">
        <Icon name="circle-check" />
        {evidence.criterion}
      </span>
    </div>
  );
}

export function FactVisual() {
  const { t, language } = usePreferences();
  const top = readyData(useShowcase())?.topFact;
  if (!top) return null;
  const settles =
    top.settles > 0
      ? t(
          pluralOf(language, top.settles) === 'one'
            ? 'landing.features.factCountOne'
            : 'landing.features.factCountOther',
          { count: formatNumber(language, top.settles) },
        )
      : t(
          pluralOf(language, top.openIn ?? 0) === 'one'
            ? 'brief.questionOpenInOne'
            : 'brief.questionOpenInOther',
          { count: formatNumber(language, top.openIn ?? 0) },
        );
  return (
    <div className="flex w-full flex-col gap-2">
      <span className="text-sm font-bold">{factLabel(t, top.fact)}</span>
      <span className="fact-bar" />
      <span className="text-xs text-muted">{settles}</span>
    </div>
  );
}

export function CalendarVisual() {
  const { t, language } = usePreferences();
  const later = readyData(useShowcase())?.trials.find((trial) => trial.opensOn);
  if (!later?.opensOn) return null;
  return (
    <div className="calendar-chip">
      <span className="calendar-chip__month">
        {formatDate(language, later.opensOn, { month: 'short' })}
      </span>
      <span className="calendar-chip__day">
        {formatDate(language, later.opensOn, { day: 'numeric' })}
      </span>
      <span className="text-xs text-muted">{t('landing.features.calendarOpens')}</span>
    </div>
  );
}

export function BriefVisual() {
  const { t } = usePreferences();
  return (
    <div className="flex w-full items-center justify-center gap-3 text-xs font-bold">
      <span className="brief-node">
        <Icon name="device" />
        {t('landing.features.briefDevice')}
      </span>
      <span className="brief-link" />
      <span className="brief-node">
        <Icon name="stethoscope" />
        {t('landing.features.briefDoctor')}
      </span>
    </div>
  );
}

export function WatchVisual() {
  const { t } = usePreferences();
  return (
    <div className="flex items-center gap-3">
      <span className="watch-ping">
        <Icon name="door" />
      </span>
      <span className="text-sm font-bold">{t('landing.features.watchNote')}</span>
    </div>
  );
}
