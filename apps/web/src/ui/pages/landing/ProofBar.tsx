import { usePreferences, useShowcase, type StatId } from '../../../application';
import { Icon, type IconName } from '../../components';
import { useCountUp } from '../../hooks/useCountUp';
import { formatNumber } from '../../lib/format';

const ICON: Record<StatId, IconName> = {
  healthData: 'shield',
  trials: 'flask',
  languages: 'languages',
  platforms: 'device',
};

function Stat({ id, value }: { id: StatId; value: number }) {
  const { t, language } = usePreferences();
  const shown = useCountUp(value);
  return (
    <div className="proof__item">
      <span className="proof__icon">
        <Icon name={ICON[id]} />
      </span>
      <dt className="proof__label">{t(`landing.stats.${id}`)}</dt>
      <dd className="proof__value">{formatNumber(language, shown)}</dd>
    </div>
  );
}

/** Four real numbers (the trial count comes from the published list) over the hero's horizon. */
export function ProofBar() {
  const { t } = usePreferences();
  const showcase = useShowcase();
  if (showcase.status !== 'ready') return null;
  return (
    <section aria-label={t('home2.proofLabel')} className="proof-wrap container">
      <dl className="proof">
        {showcase.data.stats.map((s) => (
          <Stat key={s.id} id={s.id} value={s.value} />
        ))}
      </dl>
    </section>
  );
}
