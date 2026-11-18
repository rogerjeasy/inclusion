// Content-free counts on the Privacy page (PRV-13, ECO-04): two plain toggles, each saying exactly
// what is counted. Every send shows in the ledger as public, with no patient data.
import { useFeature, usePatient, usePreferences } from '../../../application';
import { Icon } from '../Icon';
import { TurnedOff } from '../TurnedOff';

export function CountsOptIn() {
  const { t } = usePreferences();
  const { counting, actions, isDemo } = usePatient();
  const impactEnabled = useFeature('impact_counters');
  return (
    <section className="card stack stack--sm" aria-labelledby="counts-title">
      <h2 id="counts-title" className="title-lg cluster cluster--sm">
        <Icon name="activity" />
        {t('counts.title')}
      </h2>
      <p className="muted">{t('counts.lede')}</p>
      <div className="stack stack--sm">
        <label className="check">
          <input
            type="checkbox"
            checked={counting.telemetry}
            onChange={(e) => actions.setTelemetryOptIn(e.target.checked)}
          />
          <span>{t('counts.usageLabel')}</span>
        </label>
        <p className="fine-print muted">{t('counts.usageBody')}</p>
      </div>
      <div className="stack stack--sm">
        {!impactEnabled ? (
          <TurnedOff />
        ) : isDemo ? (
          <p className="fine-print">{t('counts.impactDemo')}</p>
        ) : (
          <label className="check">
            <input
              type="checkbox"
              checked={counting.impact}
              onChange={(e) => actions.setImpactOptIn(e.target.checked)}
            />
            <span>{t('counts.impactLabel')}</span>
          </label>
        )}
        <p className="fine-print muted">{t('counts.impactBody')}</p>
      </div>
      <p className="fine-print muted">{t('counts.never')}</p>
    </section>
  );
}
