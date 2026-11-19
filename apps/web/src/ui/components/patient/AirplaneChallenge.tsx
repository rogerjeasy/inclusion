// The Airplane Challenge (PRV-04): switch the network off, screen every trial, and see the proof
// from the privacy ledger (no request carried your data). Used on the dashboard the first time and
// always on the Privacy page.
import { useEffect, useState } from 'react';
import { usePatient, usePreferences, type AirplaneOutcome } from '../../../application';
import { formatNumber, pluralOf } from '../../lib/format';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';

type Phase = 'idle' | 'checking' | 'running' | AirplaneOutcome;

export function AirplaneChallenge({ id = 'airplane-title' }: { id?: string }) {
  const { t, language } = usePreferences();
  const { actions, screening, counts, programs } = usePatient();
  const [phase, setPhase] = useState<Phase>('idle');
  const [offline, setOffline] = useState(() => !actions.online());
  const n = (x: number) => formatNumber(language, x);
  const one = (x: number) => pluralOf(language, x) === 'one';

  useEffect(() => actions.onConnectivityChange(() => setOffline(!actions.online())), []);

  const start = async () => {
    setPhase('checking');
    if (!actions.online()) setPhase('running');
    const outcome = await actions.airplaneChallenge();
    setPhase(outcome);
  };
  // Waiting for airplane mode: go on by itself as soon as the browser goes offline.
  useEffect(() => {
    if (offline && typeof phase === 'object' && phase.kind === 'ONLINE') void start();
  }, [offline]);

  const canRun = programs.length > 0 && counts.confirmed > 0;
  const busy = phase === 'checking' || phase === 'running' || screening.running;

  return (
    <section className="band stack stack--sm" aria-labelledby={id} aria-busy={busy}>
      <h2 id={id} className="title-lg cluster cluster--sm">
        <Icon name="plane" />
        {t('privacy.airplaneTitle')}
      </h2>
      <p>{t('privacy.airplaneBody')}</p>
      <p className="fine-print" role="status">
        {offline ? t('airplane.offline') : t('airplane.online')}
      </p>
      <div aria-live="polite" className="stack stack--sm">
        {typeof phase === 'object' && phase.kind === 'ONLINE' && (
          <Alert>{t('airplane.stillOnline')}</Alert>
        )}
        {typeof phase === 'object' && (phase.kind === 'NO_FACTS' || phase.kind === 'NO_TRIALS') && (
          <Alert>{t(phase.kind === 'NO_FACTS' ? 'airplane.noFacts' : 'airplane.noTrials')}</Alert>
        )}
        {busy && <p>{t('airplane.running', { trials: n(programs.length) })}</p>}
        {typeof phase === 'object' && phase.kind === 'DONE' && (
          <div className="card stack stack--sm">
            <p className="cluster cluster--sm">
              <Icon name="shield" />
              <strong>{t('airplane.doneTitle', { trials: n(phase.proof.trials) })}</strong>
            </p>
            <ul className="checklist">
              <li>
                <Icon name="device" />
                <span>
                  {t(
                    one(phase.proof.onDevice)
                      ? 'airplane.proofDeviceOne'
                      : 'airplane.proofDeviceOther',
                    { count: n(phase.proof.onDevice) },
                  )}
                </span>
              </li>
              <li>
                <Icon name="lock" />
                <strong>
                  {t(
                    one(phase.proof.patientData)
                      ? 'airplane.proofPatientOne'
                      : 'airplane.proofPatientOther',
                    { count: n(phase.proof.patientData) },
                  )}
                </strong>
              </li>
              <li>
                <Icon name="globe" />
                <span>
                  {t(
                    one(phase.proof.network)
                      ? 'airplane.proofNetworkOne'
                      : 'airplane.proofNetworkOther',
                    { count: n(phase.proof.network) },
                  )}
                </span>
              </li>
            </ul>
            <p className="fine-print muted">{t('airplane.proofSource')}</p>
          </div>
        )}
      </div>
      <div className="cluster cluster--sm">
        <Button
          variant="accent"
          busy={busy}
          disabled={!canRun || busy}
          onClick={() => void start()}
        >
          {typeof phase === 'object' && phase.kind === 'ONLINE'
            ? t('airplane.retry')
            : typeof phase === 'object' && phase.kind === 'DONE'
              ? t('airplane.again')
              : t('airplane.start')}
        </Button>
      </div>
      {!canRun && <p className="fine-print muted">{t('airplane.needs')}</p>}
    </section>
  );
}
