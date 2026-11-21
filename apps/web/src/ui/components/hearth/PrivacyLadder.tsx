// The Hearth privacy ladder (PRV-14): the four places a trial question can be answered, the one in
// use now and why the higher ones were passed over; and what the ledger says went to a cloud model.
import {
  chooseRung,
  LADDER,
  useHearthOptional,
  usePatient,
  usePreferences,
  type JudgeRung,
} from '../../../application';
import { formatBytes, formatNumber } from '../../lib/format';
import { Icon, type IconName } from '../Icon';

const ICON: Record<JudgeRung, IconName> = {
  THIS_DEVICE: 'device',
  FAMILY_DEVICE: 'heart',
  CLOUD: 'cloud',
  RULES_ONLY: 'checklist',
};

export function PrivacyLadder() {
  const { t, language } = usePreferences();
  const { device, state, ledger, isDemo } = usePatient();
  const hearth = useHearthOptional();
  const settings = hearth?.membership?.settings;
  const choice = chooseRung({
    deviceReady: device.availability === 'available' && settings?.simulateNoModel !== true,
    familyAllowed: settings?.familyRelay !== false,
    familyHostReady: hearth?.host != null,
    cloudConsent: !isDemo && state.privacy === 'CLOUD_BACKUP',
    cloudAllowed: !isDemo,
  });
  const skipped = new Map(choice.skipped.map((s) => [s.rung, s.reason]));
  const cloudBytes = ledger
    .filter((e) => e.purpose === 'MODEL_CLOUD_BACKUP')
    .reduce((n, e) => n + e.bytesOut, 0);
  const family = state.lastScreening?.judgedOnFamily ?? 0;

  return (
    <section className="card stack stack--sm" aria-labelledby="ladder-title">
      <h2 id="ladder-title" className="title-lg cluster cluster--sm">
        <Icon name="route" />
        {t('hearth.ladderTitle')}
      </h2>
      <p className="muted">{t('hearth.ladderLede')}</p>
      <ol className="ladder">
        {LADDER.map((rung) => {
          const on = rung === choice.rung;
          const reason = skipped.get(rung);
          return (
            <li key={rung} className={`ladder__rung${on ? ' ladder__rung--on' : ''}`}>
              <Icon name={ICON[rung]} />
              <span className="stack stack--sm">
                <strong>
                  {rung === 'FAMILY_DEVICE' && hearth?.host
                    ? `${t('hearth.rung.FAMILY_DEVICE')} (${hearth.host.name})`
                    : t(`hearth.rung.${rung}`)}
                </strong>
                <span className="muted">{t(`hearth.rungBody.${rung}`)}</span>
                {on && <span className="badge">{t('hearth.rungInUse')}</span>}
                {!on && reason && (
                  <span className="fine-print muted">{t(`hearth.skip.${reason}`)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="cluster cluster--sm" role="status">
        <Icon name="shield" />
        <strong>
          {cloudBytes === 0
            ? t('hearth.zeroCloud')
            : t('hearth.cloudBytes', { bytes: formatBytes(language, cloudBytes) })}
        </strong>
      </p>
      {family > 0 && (
        <p className="fine-print">
          {t('hearth.familyCount', { count: formatNumber(language, family) })}
        </p>
      )}
    </section>
  );
}
