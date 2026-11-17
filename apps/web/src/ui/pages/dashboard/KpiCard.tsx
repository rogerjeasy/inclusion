import { Link } from 'react-router-dom';
import { usePreferences } from '../../../application';
import { Icon, type IconName } from '../../components';
import { useCountUp } from '../../hooks/useCountUp';
import { formatNumber } from '../../lib/format';
import { cn } from '../../lib/utils';

/** One key number: icon, value counting up, label and a short note. The whole card is a link. */
export function KpiCard({
  icon,
  value,
  label,
  note,
  to,
  tone = 'primary',
}: {
  icon: IconName;
  value: number;
  label: string;
  note: string;
  to: string;
  tone?: 'primary' | 'dawn' | 'possible' | 'needs';
}) {
  const { language } = usePreferences();
  const shown = useCountUp(value);
  return (
    <li className="kpi">
      <Link to={to} className={cn('kpi__card', `kpi__card--${tone}`)}>
        <span className="kpi__top">
          <span className="kpi__icon">
            <Icon name={icon} />
          </span>
          <Icon name="arrow-right" className="kpi__go" />
        </span>
        <span className="kpi__label">{label}</span>
        <span className="kpi__value">{formatNumber(language, shown)}</span>
        <span className="kpi__note">{note}</span>
      </Link>
    </li>
  );
}
