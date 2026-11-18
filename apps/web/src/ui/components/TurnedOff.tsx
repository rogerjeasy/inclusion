import { useT } from '../../application';
import { Icon } from './Icon';

/** What a feature shows while its Remote Config kill switch is off (OPS-05): calm, never an error. */
export function TurnedOff() {
  const t = useT();
  return (
    <div className="stack stack--sm" role="status">
      <p className="cluster cluster--sm">
        <Icon name="info" />
        <strong>{t('config.turnedOff')}</strong>
      </p>
      <p className="muted fine-print">{t('config.turnedOffBody')}</p>
    </div>
  );
}
