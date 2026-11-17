import { Link } from 'react-router-dom';
import { usePatient, usePreferences } from '../../../application';
import { Icon, type IconName } from '../../components';
import { formatNumber } from '../../lib/format';
import { PATHS } from '../../routing/paths';

/** Privacy in four numbers, all read from this device's own ledger and settings. */
export function PrivacyCard() {
  const { t, language } = usePreferences();
  const { ledger, device, state } = usePatient();
  const healthBytes = ledger
    .filter((e) => e.carriesPatientData)
    .reduce((x, e) => x + e.bytesOut, 0);
  const ai =
    device.availability === 'available'
      ? 'device'
      : state.privacy === 'CLOUD_BACKUP'
        ? 'cloud'
        : 'rules';
  const rows: readonly { icon: IconName; label: string; value: string }[] = [
    {
      icon: 'history',
      label: t('dash.privacyRequests'),
      value: formatNumber(language, ledger.length),
    },
    {
      icon: 'shield',
      label: t('dash.privacyHealth'),
      value: t('dash.privacyHealthValue', { bytes: formatNumber(language, healthBytes) }),
    },
    {
      icon: ai === 'device' ? 'device' : ai === 'cloud' ? 'cloud' : 'checklist',
      label: t('dash.privacyAi'),
      value: t(`capability.${ai}`),
    },
    {
      icon: 'trash',
      label: t('dash.privacyWipe'),
      value:
        state.autoWipeDays === null
          ? t('dash.privacyWipeOff')
          : t('privacy.autoWipeDays', { days: formatNumber(language, state.autoWipeDays) }),
    },
  ];
  return (
    <section className="card widget widget--night" aria-labelledby="privacy-card-title">
      <header className="widget__head">
        <h2 id="privacy-card-title" className="widget__title">
          {t('dash.privacyTitle')}
        </h2>
        <Link to={PATHS.privacy} className="widget__more">
          {t('dash.privacyOpen')}
          <Icon name="arrow-right" className="icon--end" />
        </Link>
      </header>
      <dl className="stat-list">
        {rows.map((r) => (
          <div key={r.label} className="stat-list__row">
            <dt>
              <Icon name={r.icon} />
              {r.label}
            </dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
