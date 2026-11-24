import { useState } from 'react';
import {
  REPORT_CARD,
  usePatient,
  usePreferences,
  type LedgerEntry,
  type PrivacyMode,
} from '../../application';
import { Alert, Button, Icon } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { AirplaneChallenge } from '../components/patient/AirplaneChallenge';
import { LockSettings } from '../components/patient/AppLock';
import { CountsOptIn } from '../components/patient/CountsOptIn';
import { PressureOptIn } from '../components/patient/PressureOptIn';
import { ReportCard } from '../components/patient/ReportCard';
import { PrivacyLadder } from '../components/hearth/PrivacyLadder';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { formatBytes, formatDate, formatNumber, pluralOf } from '../lib/format';

const WIPE_DAYS = [null, 7, 30, 90] as const;

function exportLedger(entries: readonly LedgerEntry[]) {
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'inclusion-privacy-ledger.json';
  a.click();
  URL.revokeObjectURL(url);
}

export function PrivacyPage() {
  const { t, language } = usePreferences();
  const { state, actions, device, ledger, summary, isDemo } = usePatient();
  const [confirming, setConfirming] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [wiped, setWiped] = useState(false);
  useScrollToHash();
  const n = (x: number) => formatNumber(language, x);

  const choose = (mode: PrivacyMode) => {
    if (mode === state.privacy) return;
    if (mode === 'CLOUD_BACKUP') setConfirming(true);
    else actions.setPrivacy('DEVICE_ONLY');
  };

  const onDevice = ledger.filter((e) => e.purpose === 'MODEL_ON_DEVICE').length;
  // Encrypted uploads (vault, brief, family circle) only the patient can open, and the
  // de-identified summaries the cloud backup sent, counted apart so neither hides the other.
  const encrypted = ledger.filter((e) => e.dataClass === 'ENCRYPTED').length;
  const toCloud = ledger.filter((e) => e.dataClass === 'DEIDENTIFIED').length;
  const publicDl = ledger.filter((e) => e.dataClass === 'PUBLIC').length;
  const a = device.availability;

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('privacy.eyebrow')}
        title={t('privacy.title')}
        lede={t('privacy.lede')}
      />

      <section className="card stack stack--sm" aria-labelledby="dial-title">
        <h2 id="dial-title" className="title-lg cluster cluster--sm">
          <Icon name="shield" />
          {t('privacy.dialTitle')}
        </h2>
        {isDemo && <p className="muted">{t('privacy.demoNote')}</p>}
        <fieldset className="dial">
          <legend className="visually-hidden">{t('privacy.dialTitle')}</legend>
          {(['DEVICE_ONLY', 'CLOUD_BACKUP'] as const).map((m) => (
            <label
              key={m}
              className={`dial__option${state.privacy === m ? ' dial__option--on' : ''}`}
            >
              <input
                type="radio"
                name="privacy"
                checked={state.privacy === m}
                onChange={() => choose(m)}
              />
              <span className="stack stack--sm">
                <strong className="cluster cluster--sm">
                  <Icon name={m === 'DEVICE_ONLY' ? 'device' : 'cloud'} />
                  {t(m === 'DEVICE_ONLY' ? 'privacy.dialDevice' : 'privacy.dialCloud')}
                </strong>
                <span className="muted">
                  {t(m === 'DEVICE_ONLY' ? 'privacy.dialDeviceBody' : 'privacy.dialCloudBody')}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        {confirming && (
          <div
            className="confirm-box stack stack--sm"
            role="alertdialog"
            aria-labelledby="dial-confirm-title"
          >
            <h3 id="dial-confirm-title" className="title-md">
              {t('privacy.dialConfirmTitle')}
            </h3>
            <p>{t('privacy.dialConfirmBody')}</p>
            <div className="cluster cluster--sm">
              <Button
                onClick={() => {
                  actions.setPrivacy('CLOUD_BACKUP');
                  setConfirming(false);
                  setShowSummary(true);
                }}
              >
                {t('privacy.dialConfirm')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}
        <div>
          <Button
            variant="secondary"
            aria-expanded={showSummary}
            onClick={() => setShowSummary((s) => !s)}
          >
            <Icon name="search" />
            {t('privacy.whatLeaves')}
          </Button>
        </div>
        {showSummary && (
          <div className="stack stack--sm">
            <p className="muted">{t('privacy.whatLeavesLede')}</p>
            <pre className="summary-preview scroll-x">{summary.text}</pre>
          </div>
        )}
      </section>

      <PrivacyLadder />

      <section className="card stack stack--sm" aria-labelledby="model-title">
        <h2 id="model-title" className="title-lg cluster cluster--sm">
          <Icon name="device" />
          {t('privacy.modelTitle')}
        </h2>
        <p role="status">
          {a === 'available' && t('privacy.modelAvailable')}
          {a === 'downloadable' && t('privacy.modelDownloadable')}
          {a === 'downloading' && t('privacy.modelDownloading')}
          {a === 'unavailable' && t('privacy.modelUnavailable')}
          {a === 'unsupported' && t('privacy.modelUnsupported')}
          {a === null && t('common.loading')}
        </p>
        {device.progress !== null && (
          <>
            <progress className="progress" max={1} value={device.progress} />
            <p className="fine-print">
              {t('privacy.modelProgress', {
                percent: new Intl.NumberFormat(language, { style: 'percent' }).format(
                  device.progress,
                ),
              })}
            </p>
          </>
        )}
        <div className="cluster cluster--sm">
          {(a === 'downloadable' || a === 'downloading') && (
            <Button busy={device.progress !== null} onClick={() => void actions.downloadModel()}>
              {t('privacy.modelDownload')}
            </Button>
          )}
          <Button variant="ghost" onClick={() => void actions.refreshModel()}>
            {t('privacy.modelCheck')}
          </Button>
        </div>
        {a !== 'available' && <p className="fine-print muted">{t('privacy.modelRequirements')}</p>}
      </section>

      <ReportCard card={REPORT_CARD} />

      <section className="stack stack--sm" aria-labelledby="ledger-title">
        <h2 id="ledger-title" className="title-lg cluster cluster--sm">
          <Icon name="checklist" />
          {t('privacy.ledgerTitle')}
        </h2>
        <p className="muted">{t('privacy.ledgerLede')}</p>
        <p className="ledger-summary">
          <strong>
            {t('privacy.ledgerSummary', {
              onDevice: t(
                pluralOf(language, onDevice) === 'one'
                  ? 'privacy.ledgerOnDeviceOne'
                  : 'privacy.ledgerOnDeviceOther',
                { count: n(onDevice) },
              ),
              encrypted: t(
                pluralOf(language, encrypted) === 'one'
                  ? 'privacy.ledgerEncryptedOne'
                  : 'privacy.ledgerEncryptedOther',
                { count: n(encrypted) },
              ),
              cloud: t(
                pluralOf(language, toCloud) === 'one'
                  ? 'privacy.ledgerCloudOne'
                  : 'privacy.ledgerCloudOther',
                { count: n(toCloud) },
              ),
              public: t(
                pluralOf(language, publicDl) === 'one'
                  ? 'privacy.ledgerPublicOne'
                  : 'privacy.ledgerPublicOther',
                { count: n(publicDl) },
              ),
            })}
          </strong>
        </p>
        {ledger.length === 0 ? (
          <p className="muted">{t('privacy.ledgerEmpty')}</p>
        ) : (
          <div className="scroll-x card ledger-card">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">{t('privacy.ledgerTime')}</th>
                  <th scope="col">{t('privacy.ledgerWhy')}</th>
                  <th scope="col">{t('privacy.ledgerWhere')}</th>
                  <th scope="col">{t('privacy.ledgerClass')}</th>
                  <th scope="col">{t('privacy.ledgerSize')}</th>
                </tr>
              </thead>
              <tbody>
                {[...ledger]
                  .reverse()
                  .slice(0, 200)
                  .map((e) => (
                    <tr key={e.id}>
                      <td>
                        {formatDate(language, e.at, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </td>
                      <td>{t(`privacy.purposes.${e.purpose}`)}</td>
                      <td className="nct">{e.host}</td>
                      <td>
                        <span className={`data-class data-class--${e.dataClass.toLowerCase()}`}>
                          {t(`privacy.classes.${e.dataClass}`)}
                        </span>
                      </td>
                      <td>
                        {formatBytes(language, e.bytesOut)} / {formatBytes(language, e.bytesIn)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
        {ledger.length > 0 && (
          <div>
            <Button variant="secondary" onClick={() => exportLedger(ledger)}>
              <Icon name="file" />
              {t('privacy.ledgerExport')}
            </Button>
          </div>
        )}
      </section>

      <PressureOptIn />
      <CountsOptIn />

      <AirplaneChallenge id="air-title" />

      <LockSettings />

      <section className="card stack stack--sm danger-zone" aria-labelledby="wipe-title">
        <h2 id="wipe-title" className="title-lg cluster cluster--sm">
          <Icon name="alert" />
          {t('privacy.wipeTitle')}
        </h2>
        <p className="muted">{t('privacy.wipeBody')}</p>
        <div className="field">
          <label className="field__label" htmlFor="auto-wipe">
            {t('privacy.autoWipe')}
          </label>
          <select
            id="auto-wipe"
            className="field__input"
            value={state.autoWipeDays === null ? '' : String(state.autoWipeDays)}
            onChange={(e) =>
              actions.setAutoWipe(e.target.value === '' ? null : Number(e.target.value))
            }
          >
            {WIPE_DAYS.map((d) => (
              <option key={String(d)} value={d === null ? '' : String(d)}>
                {d === null
                  ? t('privacy.autoWipeNever')
                  : t('privacy.autoWipeDays', { days: n(d) })}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Button
            variant="secondary"
            className="btn--danger"
            onClick={async () => {
              if (!window.confirm(t('privacy.wipeConfirm'))) return;
              await actions.wipe();
              setWiped(true);
            }}
          >
            {t('privacy.wipeButton')}
          </Button>
        </div>
        {wiped && <Alert>{t('privacy.wiped')}</Alert>}
      </section>
    </PatientShell>
  );
}
