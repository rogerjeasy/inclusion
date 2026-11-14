import { usePreferences, useShowcase } from '../../../application';
import { formatNumber } from '../../lib/format';

/** Four honest numbers about how Inclusion works. */
export function StatsStrip() {
  const { t, language } = usePreferences();
  const showcase = useShowcase();
  if (showcase.status !== 'ready') return null;
  return (
    <section aria-label={t('landing.stats.label')} className="container">
      <dl className="stats reveal">
        {showcase.data.stats.map((stat) => (
          <div key={stat.id} className="stats__item">
            <dt className="order-2 text-sm text-muted">{t(`landing.stats.${stat.id}`)}</dt>
            <dd className="stats__value">{formatNumber(language, stat.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
