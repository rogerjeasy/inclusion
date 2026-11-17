import { usePreferences } from '../../../application';
import { Icon, type IconName } from '../../components';
import { formatNumber } from '../../lib/format';

const SIDE: readonly IconName[] = [
  'dashboard',
  'checklist',
  'flask',
  'search',
  'bookmark',
  'shield',
];

/** Bar heights (out of 40) of the small chart: trials checked over the last weeks. Illustrative. */
const BARS = [14, 22, 18, 28, 24, 33, 30, 38];

/**
 * A desktop window showing the workspace with a synthetic patient. Decorative: the hero's picture
 * (role="img") carries the description, so everything in here is hidden from assistive tech.
 */
export function ProductWindow() {
  const { t, language } = usePreferences();
  const n = (x: number) => formatNumber(language, x);
  const rows = [
    { title: t('site.window.trialA'), pill: t('groups.POSSIBLE_MATCH'), tone: 'possible' },
    { title: t('site.window.trialB'), pill: t('groups.NEEDS_CONVERSATION'), tone: 'unknown' },
    { title: t('site.window.trialC'), pill: t('groups.POSSIBLE_MATCH'), tone: 'possible' },
  ] as const;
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
            <span className="pw__greeting">{t('site.window.greeting')}</span>
            <span className="pw__chip">{t('site.window.synthetic')}</span>
          </div>
          <div className="pw__kpis">
            <span className="pw__kpi">
              <span className="pw__kpi-value">{n(3)}</span>
              <span>{t('site.window.possible')}</span>
            </span>
            <span className="pw__kpi">
              <span className="pw__kpi-value">{n(5)}</span>
              <span>{t('site.window.needs')}</span>
            </span>
            <span className="pw__kpi">
              <span className="pw__kpi-value">{n(24)}</span>
              <span>{t('site.window.facts')}</span>
            </span>
          </div>
          <svg className="pw__chart" viewBox="0 0 160 44" preserveAspectRatio="none">
            {BARS.map((h, i) => (
              <rect key={i} x={i * 20 + 3} y={42 - h} width="14" height={h} rx="3" />
            ))}
          </svg>
          <ul className="pw__rows">
            {rows.map((r) => (
              <li key={r.title} className="pw__row">
                <span className={`pw__pill pw__pill--${r.tone}`}>
                  <Icon name={r.tone === 'possible' ? 'circle-check' : 'circle-dashed'} />
                  {r.pill}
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
