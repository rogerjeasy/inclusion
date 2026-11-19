import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  FACTS,
  dateOf,
  factDef,
  suggestedValue,
  usePatient,
  usePreferences,
  type ForgedFact,
  type TravelError,
} from '../../application';
import { Alert, Button, EmptyState, Icon, TextField } from '../components';
import { FactEditor } from '../components/patient/FactEditor';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { factHelp, factLabel, formatFactValue, tDynamic } from '../lib/facts';
import { formatDate, formatNumber, pluralOf } from '../lib/format';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { PATHS } from '../routing/paths';

const RADII = [50, 100, 200, 400, 800] as const;
const ANYWHERE_KM = 5000;

function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
}

function FactRow({
  fact,
  editing,
  onEdit,
}: {
  fact: ForgedFact;
  editing: boolean;
  onEdit: (id: string | null) => void;
}) {
  const { t, language } = usePreferences();
  const { actions, now } = usePatient();
  const def = factDef(fact.id);
  const conflict = (fact.conflicts?.length ?? 0) > 0;
  // REC-10: the most recent record (for receptor status, the latest biopsy) is the default.
  const suggestedCandidate = conflict ? suggestedValue(fact) : null;
  const suggested =
    suggestedCandidate === null
      ? null
      : ([fact, ...(fact.conflicts ?? [])].find(
          (c) =>
            JSON.stringify(c.value) === JSON.stringify(suggestedCandidate.value) &&
            c.source.document === suggestedCandidate.source.document &&
            dateOf(c) === dateOf(suggestedCandidate),
        ) ?? null);
  const status = conflict ? 'conflict' : fact.status === 'CONFIRMED' ? 'confirmed' : 'review';
  const statusLabel = conflict
    ? t('facts.statusConflict')
    : fact.status === 'CONFIRMED'
      ? t('facts.statusConfirmed')
      : t('facts.statusToReview');
  const src = tDynamic(t, `documents.${fact.source.document}`, fact.source.document);
  const help = factHelp(t, fact.id);
  const age = fact.observedAt && def?.maxAgeMonths ? monthsBetween(fact.observedAt, now) : null;
  return (
    <li className={`fact-row fact-row--${status}`}>
      <div className="fact-row__head">
        <div className="stack stack--sm fact-row__main">
          <span className="fact-row__label">{factLabel(t, fact.id)}</span>
          <span className="fact-row__value">{formatFactValue(t, language, fact.id, fact)}</span>
        </div>
        <span className={`status-tag status-tag--${status}`}>
          <Icon
            name={
              status === 'confirmed'
                ? 'circle-check'
                : status === 'conflict'
                  ? 'alert'
                  : 'circle-dashed'
            }
          />
          {statusLabel}
        </span>
      </div>
      <p className="fine-print muted">
        {t('facts.source')}:{' '}
        {fact.source.date
          ? t('facts.sourceDated', {
              source: src,
              date: formatDate(language, fact.source.date, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
            })
          : src}
        {fact.source.title ? ` · ${fact.source.title}` : ''}
        {fact.observedAt
          ? ` · ${t('facts.observed', { date: formatDate(language, fact.observedAt, { day: 'numeric', month: 'short', year: 'numeric' }) })}`
          : ''}
      </p>
      {fact.source.quote && (
        <blockquote className="evidence-quote">
          <Icon name="quote" />
          <span>
            <span className="visually-hidden">{t('facts.quote')}: </span>
            <mark>{fact.source.quote}</mark>
          </span>
        </blockquote>
      )}
      {age !== null &&
        def?.maxAgeMonths !== null &&
        def?.maxAgeMonths !== undefined &&
        age > def.maxAgeMonths && (
          <p className="fine-print">{t('facts.stale', { months: formatNumber(language, age) })}</p>
        )}
      {help && <p className="fine-print muted">{help}</p>}
      {conflict && (
        <div className="conflict stack stack--sm">
          <p>
            <strong>{t('facts.conflictTitle')}</strong> {t('facts.conflictBody')}
          </p>
          <ul className="stack stack--sm">
            {[fact, ...(fact.conflicts ?? [])].map((c, i) => (
              <li key={i} className="conflict__option">
                <div className="stack stack--sm">
                  <span className="fact-row__value">
                    {formatFactValue(t, language, fact.id, c)}
                  </span>
                  {c === suggested && (
                    <span className="chip">
                      <Icon name="history" />
                      {t('briefPlus.suggested')}
                    </span>
                  )}
                  <span className="fine-print muted">
                    {tDynamic(t, `documents.${c.source.document}`, c.source.document)}
                    {c.source.date
                      ? `, ${formatDate(language, c.source.date, { day: 'numeric', month: 'short', year: 'numeric' })}`
                      : ''}
                  </span>
                  {c.source.quote && <q className="fine-print">{c.source.quote}</q>}
                </div>
                <Button
                  variant={c === suggested ? 'primary' : 'secondary'}
                  onClick={() => actions.resolve(fact.id, c)}
                >
                  {c === suggested ? t('briefPlus.useSuggested') : t('facts.useThis')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {editing ? (
        <FactEditor
          id={fact.id}
          initial={fact}
          today={now}
          onSave={(input) => {
            actions.setFact(fact.id, input);
            onEdit(null);
          }}
          onCancel={() => onEdit(null)}
        />
      ) : (
        <div className="cluster cluster--sm">
          {fact.status !== 'CONFIRMED' && !conflict && (
            <Button variant="primary" onClick={() => actions.confirm(fact.id)}>
              <Icon name="check" />
              {t('common.confirm')}
            </Button>
          )}
          <Button variant="ghost" onClick={() => onEdit(fact.id)}>
            {t('common.edit')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              if (window.confirm(t('facts.removeConfirm'))) actions.remove(fact.id);
            }}
          >
            {t('common.remove')}
          </Button>
        </div>
      )}
    </li>
  );
}

function TravelForm() {
  const { t, language } = usePreferences();
  const { state, actions } = usePatient();
  const [zip, setZip] = useState(state.travel?.zip ?? '');
  const [radius, setRadius] = useState<number>(state.travel?.radiusKm ?? 200);
  const [error, setError] = useState<TravelError | null>(null);
  const [saved, setSaved] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const err = await actions.setTravel(zip, radius);
    setError(err);
    setSaved(err === null);
  };
  return (
    <section id="travel" className="card stack stack--sm" aria-labelledby="travel-title">
      <h2 id="travel-title" className="title-lg cluster cluster--sm">
        <Icon name="map-pin" />
        {t('travel.title')}
      </h2>
      <p className="muted">{t('travel.body')}</p>
      <form className="travel-form" onSubmit={submit}>
        <TextField
          label={t('travel.zip')}
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={10}
          value={zip}
          onChange={(e) => setZip(e.target.value)}
          error={error ? t(`travel.errors.${error}`) : undefined}
        />
        <div className="field">
          <label className="field__label" htmlFor="radius">
            {t('travel.radius')}
          </label>
          <select
            id="radius"
            className="field__input"
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          >
            {RADII.map((r) => (
              <option key={r} value={r}>
                {t('travel.radiusOption', { km: formatNumber(language, r) })}
              </option>
            ))}
            <option value={ANYWHERE_KM}>{t('travel.anywhere')}</option>
          </select>
        </div>
        <div className="cluster cluster--sm travel-form__actions">
          <Button type="submit">{t('travel.save')}</Button>
          {state.travel && (
            <Button variant="ghost" onClick={actions.clearTravel}>
              {t('travel.clear')}
            </Button>
          )}
        </div>
      </form>
      {saved && (
        <p role="status" className="muted">
          {t('travel.saved')}
        </p>
      )}
    </section>
  );
}

export function FactsPage() {
  const { t, language } = usePreferences();
  const { state, counts, actions, now } = usePatient();
  const [editing, setEditing] = useState<string | null>(null);
  const [showMissing, setShowMissing] = useState(false);
  useScrollToHash();
  const location = useLocation();
  const loadedSample = (location.state as { loadedSample?: string } | null)?.loadedSample;
  const sampleName = state.sources.find((x) => x.kind === 'SAMPLE')?.label;

  const areas = new Map<string, string[]>();
  for (const d of FACTS.values()) areas.set(d.area, [...(areas.get(d.area) ?? []), d.id]);
  const missing = [...FACTS.keys()].filter((id) => !state.facts[id]);

  return (
    <PatientShell>
      <PageHeader eyebrow={t('facts.eyebrow')} title={t('facts.title')} lede={t('facts.lede')} />
      {loadedSample && sampleName && <Alert>{t('home.loaded', { name: sampleName })}</Alert>}
      {counts.total === 0 ? (
        <EmptyState
          icon="checklist"
          title={t('empty.factsTitle')}
          body={t('empty.factsBody')}
          actions={[
            { to: PATHS.records, icon: 'file', label: t('facts.addRecords') },
            { to: PATHS.interview, icon: 'interview', label: t('shell.interview') },
          ]}
        />
      ) : (
        <div className="cluster cluster--between facts-toolbar">
          <p className="muted">
            {t(
              pluralOf(language, counts.confirmed) === 'one'
                ? 'home.factsConfirmedOne'
                : 'home.factsConfirmedOther',
              { count: formatNumber(language, counts.confirmed) },
            )}
            {counts.toReview > 0 &&
              ` · ${t('home.factsToReview', { count: formatNumber(language, counts.toReview) })}`}
            {counts.conflicts > 0 &&
              ` · ${t('home.factsConflicts', { count: formatNumber(language, counts.conflicts) })}`}
          </p>
          {counts.toReview > 0 && (
            <div className="stack stack--sm">
              <Button onClick={actions.confirmAll}>
                <Icon name="check" />
                {t('facts.confirmAll')}
              </Button>
              {counts.conflicts > 0 && (
                <span className="fine-print muted">{t('facts.confirmAllHint')}</span>
              )}
            </div>
          )}
        </div>
      )}

      {[...areas.entries()].map(([area, ids]) => {
        const present = ids
          .map((id) => state.facts[id])
          .filter((f): f is ForgedFact => f !== undefined);
        if (present.length === 0) return null;
        return (
          <section key={area} className="stack stack--sm" aria-labelledby={`area-${area}`}>
            <h2 id={`area-${area}`} className="title-lg">
              {tDynamic(t, `areas.${area}`, area)}
            </h2>
            <ul className="fact-list">
              {present.map((f) => (
                <FactRow key={f.id} fact={f} editing={editing === f.id} onEdit={setEditing} />
              ))}
            </ul>
            {area === 'TREATMENT' && (
              <Link to={PATHS.timeline} className="cluster cluster--sm">
                <Icon name="calendar" />
                {t('facts.timelineLink')}
              </Link>
            )}
          </section>
        );
      })}

      <TravelForm />

      <section className="stack stack--sm" aria-labelledby="missing-title">
        <h2 id="missing-title" className="title-lg">
          {t('facts.missingTitle')}
        </h2>
        <p className="muted">{t('facts.missingBody')}</p>
        <div>
          <Button
            variant="secondary"
            aria-expanded={showMissing}
            onClick={() => setShowMissing((s) => !s)}
          >
            {showMissing
              ? t('facts.hideMissing')
              : t('facts.showMissing', { count: formatNumber(language, missing.length) })}
          </Button>
        </div>
        {showMissing && (
          <ul className="fact-list">
            {missing.map((id) => (
              <li key={id} className="fact-row fact-row--missing">
                <div className="fact-row__head">
                  <div className="stack stack--sm fact-row__main">
                    <span className="fact-row__label">{factLabel(t, id)}</span>
                    <span className="muted">{t('facts.statusMissing')}</span>
                  </div>
                  {editing !== id && (
                    <Button variant="ghost" onClick={() => setEditing(id)}>
                      {t('facts.add')}
                    </Button>
                  )}
                </div>
                {editing === id && (
                  <FactEditor
                    id={id}
                    today={now}
                    onSave={(input) => {
                      actions.setFact(id, input);
                      setEditing(null);
                    }}
                    onCancel={() => setEditing(null)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {counts.confirmed > 0 && (
        <Alert>
          <Link to={PATHS.results}>{t('home.checkTrials')}</Link>
        </Alert>
      )}
    </PatientShell>
  );
}
