import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  usePatient,
  usePreferences,
  type ImportError,
  type ImportSummary,
} from '../../application';
import { Alert, Button, ButtonLink, Icon, TextField } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { formatNumber } from '../lib/format';
import { PATHS } from '../routing/paths';
import { SamplePicker } from './DashboardPage';

type Outcome = ImportSummary | ImportError | null;

function OutcomeAlert({ outcome }: { outcome: Outcome }) {
  const { t, language } = usePreferences();
  if (outcome === null) return null;
  if (typeof outcome === 'string')
    return <Alert tone="error">{t(`records.errors.${outcome}`)}</Alert>;
  return (
    <Alert>
      {t('records.imported', { facts: formatNumber(language, outcome.facts) })}{' '}
      {outcome.fromModel > 0 &&
        t('records.importedModel', { count: formatNumber(language, outcome.fromModel) })}{' '}
      <Link to={PATHS.facts}>{t('records.reviewNow')}</Link>
    </Alert>
  );
}

export function RecordsPage() {
  const { t, language } = usePreferences();
  const { actions, isDemo, state, device } = usePatient();
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [report, setReport] = useState('');
  const [reportTitle, setReportTitle] = useState('');
  const [portalError, setPortalError] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const finishing = useRef(false);

  // Returning from the patient portal's sign-in (SMART on FHIR redirect).
  useEffect(() => {
    if (finishing.current || !actions.portalReturning()) return;
    finishing.current = true;
    setBusy('portal');
    actions
      .completePortal()
      .then(setOutcome, () => setPortalError(true))
      .finally(() => setBusy(null));
  }, []);

  const runImport = async (key: string, f: () => Promise<Outcome>) => {
    setBusy(key);
    setOutcome(null);
    try {
      setOutcome(await f());
    } finally {
      setBusy(null);
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runImport('file', async () => actions.importFhir(await file.text(), file.name));
  };
  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runImport('photo', () => actions.readPhoto(file, file.name));
  };
  const onReport = async (e: FormEvent) => {
    e.preventDefault();
    if (report.trim() === '') return;
    await runImport('report', () =>
      actions.readReport(report, reportTitle.trim() || t('records.reportTitleDefault')),
    );
  };

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('records.eyebrow')}
        title={t('records.title')}
        lede={t('records.lede')}
      />
      {busy === 'portal' && <Alert>{t('records.portalReturning')}</Alert>}
      {portalError && <Alert tone="error">{t('records.portalFailed')}</Alert>}
      <OutcomeAlert outcome={outcome} />

      <SamplePicker />

      {isDemo && <Alert>{t('records.demoOnly')}</Alert>}

      <div className="grid records-grid">
        <section className="card stack stack--sm" aria-labelledby="interview-title">
          <h2 id="interview-title" className="title-lg cluster cluster--sm">
            <Icon name="interview" />
            {t('interview.cardTitle')}
          </h2>
          <p className="muted">{t('interview.cardBody')}</p>
          <div>
            <ButtonLink to={PATHS.interview} variant="secondary">
              {t('interview.start')}
            </ButtonLink>
          </div>
        </section>

        <section className="card stack stack--sm" aria-labelledby="portal-title">
          <h2 id="portal-title" className="title-lg cluster cluster--sm">
            <Icon name="link" />
            {t('records.portalTitle')}
          </h2>
          <p className="muted">{t('records.portalBody')}</p>
          <p className="fine-print">{t('records.portalNote')}</p>
          <div>
            <Button
              variant="secondary"
              busy={busy === 'portal'}
              onClick={() => void actions.connectPortal(PATHS.records)}
            >
              {t('records.portalButton')}
            </Button>
          </div>
        </section>

        <section className="card stack stack--sm" aria-labelledby="file-title">
          <h2 id="file-title" className="title-lg cluster cluster--sm">
            <Icon name="file" />
            {t('records.fileTitle')}
          </h2>
          <p className="muted">{t('records.fileBody')}</p>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.ndjson,application/json,application/fhir+json"
            className="visually-hidden"
            onChange={onFile}
            tabIndex={-1}
            aria-hidden="true"
          />
          <div>
            <Button
              variant="secondary"
              disabled={isDemo}
              busy={busy === 'file'}
              onClick={() => fileRef.current?.click()}
            >
              {t('records.fileButton')}
            </Button>
          </div>
        </section>

        <section className="card stack stack--sm" aria-labelledby="photo-title">
          <h2 id="photo-title" className="title-lg cluster cluster--sm">
            <Icon name="device" />
            {t('records.photoTitle')}
          </h2>
          <p className="muted">{t('records.photoBody')}</p>
          {device.availability !== 'available' && (
            <p className="fine-print">{t('records.photoNeedsModel')}</p>
          )}
          <input
            ref={photoRef}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            className="visually-hidden"
            onChange={onPhoto}
            tabIndex={-1}
            aria-hidden="true"
          />
          <div>
            <Button
              variant="secondary"
              disabled={isDemo || device.availability !== 'available'}
              busy={busy === 'photo'}
              onClick={() => photoRef.current?.click()}
            >
              {t('records.photoButton')}
            </Button>
          </div>
        </section>

        <section className="card stack stack--sm" aria-labelledby="timeline-title">
          <h2 id="timeline-title" className="title-lg cluster cluster--sm">
            <Icon name="calendar" />
            {t('records.timelineTitle')}
          </h2>
          <p className="muted">{t('records.timelineBody')}</p>
          <div>
            <ButtonLink to={PATHS.timeline} variant="secondary">
              {t('records.timelineButton')}
            </ButtonLink>
          </div>
        </section>
      </div>

      <section className="card stack stack--sm" aria-labelledby="report-title">
        <h2 id="report-title" className="title-lg cluster cluster--sm">
          <Icon name="search" />
          {t('records.reportTitle')}
        </h2>
        <p className="muted">{t('records.reportBody')}</p>
        <form className="stack stack--sm" onSubmit={onReport}>
          <TextField
            label={t('records.reportTitleLabel')}
            value={reportTitle}
            onChange={(e) => setReportTitle(e.target.value)}
            disabled={isDemo}
          />
          <div className="field">
            <label className="field__label" htmlFor="report-text">
              {t('records.reportLabel')}
            </label>
            <textarea
              id="report-text"
              className="field__input field__textarea"
              rows={8}
              value={report}
              onChange={(e) => setReport(e.target.value)}
              disabled={isDemo}
            />
          </div>
          <div>
            <Button
              type="submit"
              disabled={isDemo || report.trim() === ''}
              busy={busy === 'report'}
            >
              {t('records.reportButton')}
            </Button>
          </div>
        </form>
      </section>

      {state.sources.length > 0 && (
        <section className="stack stack--sm" aria-labelledby="sources-title">
          <h2 id="sources-title" className="title-lg">
            {t('records.sourcesTitle')}
          </h2>
          <ul className="stack stack--sm">
            {state.sources.map((s) => (
              <li key={`${s.at}-${s.label}`} className="muted">
                {t('records.sourceLine', {
                  kind: t(`records.source.${s.kind}`),
                  label: s.label,
                  count: formatNumber(language, s.facts),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </PatientShell>
  );
}
