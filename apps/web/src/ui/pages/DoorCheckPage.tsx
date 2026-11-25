import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  factDef,
  searchDrugs,
  usePatient,
  usePreferences,
  type DoorCheckItem,
  type DoorCheckSummary,
} from '../../application';
import { Alert, Button, ButtonLink, EmptyState, Icon, TextField } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { enumLabel } from '../lib/facts';
import { formatNumber, pluralOf } from '../lib/format';
import { PATHS, trialPath } from '../routing/paths';

function Items({ items }: { items: readonly DoorCheckItem[] }) {
  const { t } = usePreferences();
  return (
    <ul className="stack stack--sm">
      {items.map((i) => (
        <li key={i.nctId} className="card stack stack--sm">
          <Link to={trialPath(i.nctId)}>{i.title}</Link>
          <span className="nct">{i.nctId}</span>
          {i.spans.length > 0 && (
            <>
              <p className="fine-print">{t('door.because')}</p>
              {i.spans.map((s, k) => (
                <blockquote key={k} className="rule-quote">
                  {s}
                </blockquote>
              ))}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DoorCheckPage() {
  const { t, language } = usePreferences();
  const { actions, insights, programs, counts } = usePatient();
  const loadingTrials = programs.length === 0 && counts.confirmed > 0;
  const listId = useId();
  const [drug, setDrug] = useState('');
  const [cls, setCls] = useState('');
  const [newLine, setNewLine] = useState(true);
  const [result, setResult] = useState<DoorCheckSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const classes = factDef('prior_therapy_classes')?.domain ?? [];
  const suggestions = searchDrugs(drug);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setAdded(false);
    setError(null);
    if (!insights) return setError(t(loadingTrials ? 'trials.loading' : 'door.needResults'));
    const r = drug.trim()
      ? actions.doorCheck({ kind: 'drug', text: drug }, newLine)
      : cls
        ? actions.doorCheck({ kind: 'class', therapyClass: cls }, newLine)
        : null;
    if (!r) return setError(t('door.unknownDrug'));
    setResult(r);
  };

  const n = (x: number) => formatNumber(language, x);
  const label = result
    ? result.label === result.therapyClass
      ? enumLabel(t, result.label)
      : `${result.label} (${enumLabel(t, result.therapyClass)})`
    : '';

  return (
    <PatientShell>
      <PageHeader eyebrow={t('door.eyebrow')} title={t('door.title')} lede={t('door.lede')} />
      {!insights && !loadingTrials ? (
        <EmptyState
          icon="door"
          title={t('empty.doorTitle')}
          body={t('empty.doorBody')}
          actions={
            counts.confirmed === 0
              ? [
                  counts.total > 0
                    ? { to: PATHS.facts, icon: 'checklist', label: t('empty.reviewFacts') }
                    : { to: PATHS.records, icon: 'file', label: t('facts.addRecords') },
                ]
              : [{ to: PATHS.results, icon: 'flask', label: t('empty.checkTrials') }]
          }
        />
      ) : (
        <form className="card stack stack--sm" onSubmit={submit}>
          <TextField
            label={t('door.drug')}
            placeholder={t('door.drugHint')}
            list={listId}
            value={drug}
            onChange={(e) => {
              setDrug(e.target.value);
              if (e.target.value) setCls('');
            }}
            autoComplete="off"
          />
          <datalist id={listId}>
            {suggestions
              .flatMap((d) => [d.name, ...d.aliases.slice(0, 1)])
              .map((name) => (
                <option key={name} value={name} />
              ))}
          </datalist>
          <div className="field">
            <label className="field__label" htmlFor="door-class">
              {t('door.orClass')}
            </label>
            <select
              id="door-class"
              className="field__input"
              value={cls}
              onChange={(e) => {
                setCls(e.target.value);
                if (e.target.value) setDrug('');
              }}
            >
              <option value="">{t('facts.choose')}</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {enumLabel(t, c)}
                </option>
              ))}
            </select>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={newLine}
              onChange={(e) => setNewLine(e.target.checked)}
            />
            <span>{t('door.newLine')}</span>
          </label>
          <div>
            <Button
              type="submit"
              disabled={(!drug.trim() && !cls) || loadingTrials}
              busy={loadingTrials}
            >
              <Icon name="door" />
              {t('door.check')}
            </Button>
          </div>
        </form>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <section className="stack stack--md" aria-labelledby="door-result" aria-live="polite">
          <h2 id="door-result" className="title-lg">
            {t('door.resultTitle', { drug: label })}
          </h2>
          <div className="grid door-grid">
            <div className="stack stack--sm">
              <h3 className="title-md cluster cluster--sm">
                <Icon name="alert" />
                {result.closes.length > 0
                  ? t('door.closes', { count: n(result.closes.length), total: n(result.before) })
                  : t('door.closesNone')}
              </h3>
              <Items items={result.closes} />
            </div>
            <div className="stack stack--sm">
              <h3 className="title-md cluster cluster--sm">
                <Icon name="door" />
                {result.opens.length > 0
                  ? t(
                      pluralOf(language, result.opens.length) === 'one'
                        ? 'door.opensOne'
                        : 'door.opensOther',
                      {
                        count: n(result.opens.length),
                      },
                    )
                  : t('door.opensNone')}
              </h3>
              <Items items={result.opens} />
            </div>
          </div>
          {result.shifts > 0 && (
            <p className="muted">
              {t(
                pluralOf(language, result.shifts) === 'one' ? 'door.shiftsOne' : 'door.shiftsOther',
                {
                  count: n(result.shifts),
                },
              )}
            </p>
          )}
          <Alert>{t('door.talk')}</Alert>
          <div className="cluster cluster--sm">
            <Button
              variant="secondary"
              onClick={() => {
                actions.rememberDoorCheck(result);
                setAdded(true);
              }}
            >
              <Icon name="stethoscope" />
              {t('door.addToBrief')}
            </Button>
            <ButtonLink
              variant="secondary"
              to={PATHS.crossroads}
              state={{ therapyClass: result.therapyClass, label: result.label }}
            >
              <Icon name="signpost" />
              {t('crossroads.fromDoor')}
            </ButtonLink>
            {added && <span role="status">{t('door.added')}</span>}
          </div>
          <p className="fine-print muted">{t('crossroads.fromDoorHint')}</p>
        </section>
      )}
      <p className="fine-print muted">{t('common.notAdvice')}</p>
    </PatientShell>
  );
}
