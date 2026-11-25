// Results Before the Call (RBC): new lab values and reports, read on this device, with calm mode,
// the trial doors they moved, and questions for the care team. The inbox shows only what is new
// since the vault last saw it.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  HOLD_REMINDER_DAYS,
  usePatient,
  usePreferences,
  useResults,
  type CheckOutcome,
} from '../../application';
import { Alert, Button, EmptyState, Icon } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { DeliveryCard } from '../components/results/DeliveryCard';
import { formatNumber, pluralOf } from '../lib/format';
import { PATHS } from '../routing/paths';

function CalmCard() {
  const { t } = usePreferences();
  const { results, actions } = useResults();
  const [editing, setEditing] = useState(results.calm === undefined);
  if (!editing && results.calm)
    return (
      <p className="cluster cluster--sm">
        <Icon name="heart" />
        <span>
          {t('inbox.calm.current', {
            choice: t(
              results.calm === 'AFTER_CALL' ? 'inbox.calm.afterCall' : 'inbox.calm.explain',
            ),
          })}
        </span>
        <Button variant="ghost" onClick={() => setEditing(true)}>
          {t('inbox.calm.change')}
        </Button>
      </p>
    );
  const pick = (mode: 'AFTER_CALL' | 'EXPLAIN') => {
    actions.setCalm(mode);
    setEditing(false);
  };
  return (
    <section className="card stack stack--sm" aria-labelledby="calm-title">
      <h2 id="calm-title" className="title-lg cluster cluster--sm">
        <Icon name="heart" />
        {t('inbox.calm.title')}
      </h2>
      <p className="muted">{t('inbox.calm.body')}</p>
      <div className="grid grid--calm">
        <button
          type="button"
          className="calm-choice"
          aria-pressed={results.calm === 'AFTER_CALL'}
          onClick={() => pick('AFTER_CALL')}
        >
          <strong>{t('inbox.calm.afterCall')}</strong>
          <span className="fine-print">
            {t('inbox.calm.afterCallHint', { days: HOLD_REMINDER_DAYS })}
          </span>
        </button>
        <button
          type="button"
          className="calm-choice"
          aria-pressed={results.calm === 'EXPLAIN'}
          onClick={() => pick('EXPLAIN')}
        >
          <strong>{t('inbox.calm.explain')}</strong>
          <span className="fine-print">{t('inbox.calm.explainHint')}</span>
        </button>
      </div>
    </section>
  );
}

const OUTCOME_TEXT = {
  NO_SOURCE: 'noSource',
  RECONNECT: 'reconnect',
  NOT_FHIR: 'notFhir',
  DEMO_ONLY: 'demoOnly',
  DISABLED: 'disabled',
  NOT_AN_IMAGE: 'notImage',
  TOO_LARGE: 'tooLarge',
  MODEL_UNAVAILABLE: 'modelUnavailable',
  UNREADABLE: 'unreadable',
  FAILED: 'failed',
} as const satisfies Readonly<
  Record<Exclude<CheckOutcome['kind'], 'NEW' | 'NOTHING_NEW' | 'CANCELLED'>, string>
>;

export function InboxPage() {
  const { t, language } = usePreferences();
  const { isDemo, device, ready: patientReady } = usePatient();
  const { results, held, reminderDue, portalConnected, actions, ready } = useResults();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const finishing = useRef(false);

  const run = async (f: () => Promise<CheckOutcome>) => {
    setBusy(true);
    setOutcome(null);
    try {
      setOutcome(await f());
    } finally {
      setBusy(false);
    }
  };

  // Leaving the inbox: what it showed as new is now opened (the Today count goes back to zero).
  const markAllSeen = useRef(actions.markAllSeen);
  markAllSeen.current = actions.markAllSeen;
  useEffect(() => () => markAllSeen.current(), []);

  // Back from the portal's sign-in: finish it once and pull the records.
  useEffect(() => {
    if (!patientReady || finishing.current || !actions.portalReturning()) return;
    finishing.current = true;
    void run(() => actions.completePortal());
  }, [patientReady]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await run(async () => actions.importFile(await f.text(), f.name));
  };
  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await run(() => actions.snapPhoto(f, f.name));
  };

  const shown = results.deliveries.filter((d) => d.status !== 'HELD');
  const message = (() => {
    if (!outcome || outcome.kind === 'CANCELLED') return null;
    if (outcome.kind === 'NEW') return { tone: 'info' as const, text: t('inbox.outcome.new') };
    if (outcome.kind === 'NOTHING_NEW')
      return {
        tone: 'info' as const,
        text:
          outcome.backfill > 0
            ? t(
                `inbox.outcome.backfill${pluralOf(language, outcome.backfill) === 'one' ? 'One' : 'Other'}`,
                {
                  count: formatNumber(language, outcome.backfill),
                },
              )
            : t('inbox.outcome.nothingNew'),
      };
    return { tone: 'error' as const, text: t(`inbox.outcome.${OUTCOME_TEXT[outcome.kind]}`) };
  })();

  return (
    <PatientShell>
      <PageHeader eyebrow={t('inbox.eyebrow')} title={t('inbox.title')} lede={t('inbox.lede')} />
      {ready && <CalmCard />}

      <section className="card stack stack--sm" aria-labelledby="sources-title" aria-busy={busy}>
        <h2 id="sources-title" className="title-lg">
          {t('inbox.sources.title')}
        </h2>
        <p className="muted">{isDemo ? t('inbox.sources.demo') : t('inbox.sources.body')}</p>
        <div className="cluster cluster--sm">
          {isDemo || portalConnected ? (
            <Button busy={busy} onClick={() => void run(() => actions.check())}>
              <Icon name="restart" />
              {t(isDemo ? 'inbox.checkDemo' : 'inbox.check')}
            </Button>
          ) : (
            <Button busy={busy} onClick={() => void actions.connectPortal(PATHS.inbox)}>
              <Icon name="link" />
              {t('inbox.sources.connect')}
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={isDemo || busy}
            onClick={() => file.current?.click()}
          >
            <Icon name="upload" />
            {t('inbox.sources.file')}
          </Button>
          <Button
            variant="secondary"
            disabled={isDemo || busy || device.availability !== 'available'}
            onClick={() => photo.current?.click()}
          >
            <Icon name="device" />
            {t('inbox.sources.photo')}
          </Button>
        </div>
        {portalConnected && !isDemo && <p className="fine-print">{t('inbox.sources.connected')}</p>}
        <p className="fine-print">
          {t('inbox.sources.photoBody')}
          {device.availability !== 'available' && ` ${t('inbox.sources.photoNeedsModel')}`}
        </p>
        <input
          ref={file}
          type="file"
          accept=".json,.ndjson,application/json,application/fhir+json"
          className="visually-hidden"
          onChange={(e) => void onFile(e)}
          tabIndex={-1}
          aria-hidden="true"
        />
        <input
          ref={photo}
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          className="visually-hidden"
          onChange={(e) => void onPhoto(e)}
          tabIndex={-1}
          aria-hidden="true"
        />
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
      </section>

      {held > 0 && (
        <section
          className="card stack stack--sm held-card"
          aria-labelledby="held-title"
          role="status"
        >
          <h2 id="held-title" className="title-lg cluster cluster--sm">
            <Icon name="bell" />
            {t('inbox.held.title')}
          </h2>
          {reminderDue && <p>{t('inbox.held.reminder')}</p>}
          <p className="muted">
            {t(`inbox.held.body${pluralOf(language, held) === 'one' ? 'One' : 'Other'}`, {
              count: formatNumber(language, held),
            })}
          </p>
          <div className="cluster cluster--sm">
            <Button onClick={() => actions.teamCalled()}>
              <Icon name="check" />
              {t('inbox.held.called')}
            </Button>
            <Button variant="secondary" onClick={() => actions.remindLater()}>
              <Icon name="calendar" />
              {t('inbox.held.later')}
            </Button>
          </div>
        </section>
      )}

      {shown.length === 0 && held === 0 ? (
        <EmptyState icon="trend" title={t('inbox.empty.title')} body={t('inbox.empty.body')} />
      ) : (
        <div className="stack stack--lg">
          {shown.map((d) => (
            <DeliveryCard key={d.id} delivery={d} />
          ))}
        </div>
      )}
    </PatientShell>
  );
}
