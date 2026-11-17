import {
  usePreferences,
  useShowcase,
  type MatchStatus,
  type MessageKey,
} from '../../../application';
import { Icon, type IconName } from '../../components';
import { formatNumber } from '../../lib/format';
import { barHeights } from '../../lib/showcase';

const SIDE: readonly IconName[] = [
  'dashboard',
  'checklist',
  'flask',
  'search',
  'bookmark',
  'shield',
];

const PILL: Record<MatchStatus, { icon: IconName; label: MessageKey }> = {
  possible: { icon: 'circle-check', label: 'groups.POSSIBLE_MATCH' },
  unknown: { icon: 'circle-dashed', label: 'groups.NEEDS_CONVERSATION' },
  later: { icon: 'calendar', label: 'landing.features.calendarOpens' },
};

/**
 * A desktop window showing the workspace with the showcase's synthetic patient: their real result
 * counts, their top trials, and the trial list by phase. Decorative: the hero's picture
 * (role="img") carries the description, so everything in here is hidden from assistive tech.
 */
export function ProductWindow() {
  const { t, language } = usePreferences();
  const showcase = useShowcase();
  const data = showcase.status === 'ready' ? showcase.data : null;
  const n = (x: number) => formatNumber(language, x);
  const bars = barHeights(data?.phases ?? []);
  const kpis = data
    ? [
        { value: data.patient.groups.POSSIBLE_MATCH, label: t('site.window.possible') },
        { value: data.patient.groups.NEEDS_CONVERSATION, label: t('site.window.needs') },
        { value: data.patient.facts, label: t('site.window.facts') },
      ]
    : [];
  return (
    <div className="pw">
      <div className="pw__bar">
        <span className="pw__dots">
          <span />
          <span />
          <span />
        </span>
        <span className="pw__address">
          <Icon name="lock" />
          {t('site.window.address')}
        </span>
      </div>
      <div className="pw__body">
        <div className="pw__side">
          <img src="/icon.svg" alt="" className="pw__logo" width={28} height={28} />
          {SIDE.map((icon, i) => (
            <span key={icon} className={i === 0 ? 'pw__nav pw__nav--on' : 'pw__nav'}>
              <Icon name={icon} />
            </span>
          ))}
        </div>
        <div className="pw__main">
          <div className="pw__head">
            <span className="pw__greeting">
              {data ? t('site.window.greeting', { name: data.patient.name }) : t('app.name')}
            </span>
            <span className="pw__chip">{t('site.window.synthetic')}</span>
          </div>
          <div className="pw__kpis">
            {kpis.map((k) => (
              <span key={k.label} className="pw__kpi">
                <span className="pw__kpi-value">{n(k.value)}</span>
                <span>{k.label}</span>
              </span>
            ))}
          </div>
          {bars.length > 0 && (
            <svg
              className="pw__chart"
              viewBox={`0 0 ${bars.length * 20} 44`}
              preserveAspectRatio="none"
            >
              {bars.map((h, i) => (
                <rect key={i} x={i * 20 + 3} y={42 - h} width="14" height={h} rx="3" />
              ))}
            </svg>
          )}
          <ul className="pw__rows">
            {(data?.trials ?? []).slice(0, 3).map((r) => (
              <li key={r.id} className="pw__row">
                <span className={`pw__pill pw__pill--${r.status}`}>
                  <Icon name={PILL[r.status].icon} />
                  {t(PILL[r.status].label)}
                </span>
                <span className="pw__row-title">{r.title}</span>
              </li>
            ))}
          </ul>
          <span className="pw__foot">
            <Icon name="device" />
            {t('site.window.onDevice')}
          </span>
        </div>
      </div>
    </div>
  );
}
