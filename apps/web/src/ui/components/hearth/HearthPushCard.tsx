// Hearth push on the Family circle page: turn the generic "Inclusion has an update" notice on or
// off for this device. The text says plainly what the server keeps and what a notice carries.
import { useState } from 'react';
import { useHearthPush, usePreferences } from '../../../application';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function HearthPushCard() {
  const { t } = usePreferences();
  const { status, enable, disable } = useHearthPush();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const turnOn = async () => {
    setBusy(true);
    const r = await enable();
    setBusy(false);
    setNotice(
      r === 'ON'
        ? t('hearthPush.turnedOn')
        : r === 'BLOCKED'
          ? t('hearthPush.blocked')
          : t('hearthPush.failed'),
    );
  };
  const turnOff = async () => {
    setBusy(true);
    await disable();
    setBusy(false);
    setNotice(t('hearthPush.turnedOff'));
  };

  return (
    <section className="card stack stack--sm" aria-labelledby="push-title">
      <h2 id="push-title" className="title-lg cluster cluster--sm">
        <Icon name="bell" />
        {t('hearthPush.cardTitle')}
      </h2>
      <p>{t('hearthPush.lede')}</p>
      {status === 'UNAVAILABLE' && <p className="muted">{t('hearthPush.unavailable')}</p>}
      {status === 'DEMO' && <p className="muted">{t('hearthPush.demo')}</p>}
      {status === 'BLOCKED' && <p className="muted">{t('hearthPush.blocked')}</p>}
      {(status === 'ON' || status === 'OFF') && (
        <>
          <p role="status">
            <strong>
              {status === 'ON' ? t('hearthPush.statusOn') : t('hearthPush.statusOff')}
            </strong>
          </p>
          <div>
            {status === 'ON' ? (
              <Button variant="secondary" disabled={busy} onClick={() => void turnOff()}>
                {t('hearthPush.turnOff')}
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => void turnOn()}>
                {t('hearthPush.turnOn')}
              </Button>
            )}
          </div>
        </>
      )}
      {notice && <Alert>{notice}</Alert>}
      <p className="fine-print muted">{t('hearthPush.privacy')}</p>
    </section>
  );
}
