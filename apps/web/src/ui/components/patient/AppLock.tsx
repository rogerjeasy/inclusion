// App lock (PRV-09): the setting on the Privacy page, and the lock screen every workspace screen
// shows while locked. Uses the device's own fingerprint, face or PIN; where there is none, says so
// plainly and explains what still protects the data.
import { useEffect, useState } from 'react';
import { usePatient, usePreferences, type LockSupport } from '../../../application';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function LockSettings() {
  const { t } = usePreferences();
  const { lock, actions } = usePatient();
  const [support, setSupport] = useState<LockSupport | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void actions.lockSupport().then((s) => live && setSupport(s));
    return () => {
      live = false;
    };
  }, []);

  const run = async (f: () => Promise<boolean>) => {
    setBusy(true);
    setFailed(false);
    const ok = await f();
    setBusy(false);
    setFailed(!ok);
  };

  return (
    <section className="card stack stack--sm" aria-labelledby="lock-title">
      <h2 id="lock-title" className="title-lg cluster cluster--sm">
        <Icon name="fingerprint" />
        {t('lock.title')}
      </h2>
      <p className="muted">{t('lock.lede')}</p>
      {support === null && <p className="muted">{t('common.loading')}</p>}
      {support !== null && support !== 'available' && !lock.enabled && (
        <Alert>{t(support === 'unsupported' ? 'lock.unsupported' : 'lock.noAuthenticator')}</Alert>
      )}
      {(support === 'available' || lock.enabled) && (
        <>
          <p role="status">
            <strong>{lock.enabled ? t('lock.on') : t('lock.off')}</strong>
          </p>
          <div className="cluster cluster--sm">
            {lock.enabled ? (
              <>
                <Button variant="secondary" onClick={actions.lockNow}>
                  <Icon name="lock" />
                  {t('lock.lockNow')}
                </Button>
                <Button variant="ghost" busy={busy} onClick={() => void run(actions.disableLock)}>
                  {t('lock.turnOff')}
                </Button>
              </>
            ) : (
              <Button
                busy={busy}
                onClick={() => void run(() => actions.enableLock(t('lock.passkeyName')))}
              >
                <Icon name="fingerprint" />
                {t('lock.turnOn')}
              </Button>
            )}
          </div>
          {failed && <Alert tone="error">{t('lock.failed')}</Alert>}
        </>
      )}
      <p className="fine-print muted">{t('lock.encrypted')}</p>
    </section>
  );
}

export function LockScreen() {
  const { t } = usePreferences();
  const { actions } = usePatient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const unlock = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await actions.unlock();
    setBusy(false);
    setFailed(!ok);
  };
  return (
    <section className="card stack stack--sm" aria-labelledby="locked-title">
      <h1 id="locked-title" className="title-xl cluster cluster--sm">
        <Icon name="lock" />
        {t('lock.lockedTitle')}
      </h1>
      <p>{t('lock.lockedBody')}</p>
      <div>
        <Button size="lg" busy={busy} onClick={() => void unlock()}>
          <Icon name="fingerprint" />
          {t('lock.unlock')}
        </Button>
      </div>
      {failed && <Alert tone="error">{t('lock.failed')}</Alert>}
    </section>
  );
}
