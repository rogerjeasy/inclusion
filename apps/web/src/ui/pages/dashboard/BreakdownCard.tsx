import { usePreferences, type Group } from '../../../application';
import { ButtonLink, Icon, type IconName } from '../../components';
import { donutSegments, type GroupCount } from '../../lib/dashboard';
import { formatNumber } from '../../lib/format';
import { PATHS } from '../../routing/paths';

const R = 42;
const C = 2 * Math.PI * R;

const GROUP_ICON: Record<Group, IconName> = {
  POSSIBLE_MATCH: 'circle-check',
  NEEDS_CONVERSATION: 'circle-dashed',
  NOT_A_MATCH: 'alert',
};

/** Results by group: a donut with a legend that names each group, its icon and its count. */
export function BreakdownCard({ counts }: { counts: readonly GroupCount[] | null }) {
  const { t, language } = usePreferences();
  const total = counts?.reduce((x, g) => x + g.count, 0) ?? 0;
  const segments = counts ? donutSegments(counts, C) : [];
  return (
    <section className="card widget" aria-labelledby="breakdown-title">
      <header className="widget__head">
        <div>
          <h2 id="breakdown-title" className="widget__title">
            {t('dash.breakdownTitle')}
          </h2>
          <p className="widget__lede">
            {total > 0
              ? t('dash.breakdownLede', { total: formatNumber(language, total) })
              : t('dash.breakdownEmpty')}
          </p>
        </div>
      </header>
      {counts && total > 0 ? (
        <div className="donut">
          <figure className="donut__figure">
            <svg viewBox="0 0 100 100" role="img" aria-label={t('dash.breakdownChart')}>
              <circle cx="50" cy="50" r={R} className="donut__track" />
              {segments.map((s) => (
                <circle
                  key={s.group}
                  cx="50"
                  cy="50"
                  r={R}
                  className={`donut__arc donut__arc--${s.group}`}
                  strokeDasharray={s.dash}
                  strokeDashoffset={s.offset}
                  transform="rotate(-90 50 50)"
                />
              ))}
            </svg>
            <figcaption className="donut__center" aria-hidden="true">
              <span className="donut__total">{formatNumber(language, total)}</span>
            </figcaption>
          </figure>
          <ul className="donut__legend">
            {counts.map((g) => (
              <li key={g.group} className={`legend legend--${g.group}`}>
                <span className="legend__swatch" aria-hidden="true">
                  <Icon name={GROUP_ICON[g.group]} />
                </span>
                <span className="legend__label">{t(`groups.${g.group}`)}</span>
                <span className="legend__count">{formatNumber(language, g.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="widget__empty">
          <ButtonLink to={PATHS.results} variant="primary">
            <Icon name="flask" />
            {t('home.checkTrials')}
          </ButtonLink>
        </div>
      )}
    </section>
  );
}
