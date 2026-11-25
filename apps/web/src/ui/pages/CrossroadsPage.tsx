// Crossroads: "which choice keeps my options alive?" Two to four paths side by
// side, each with the trial doors it leaves open, its burden, travel and a timeline. Computed on
// the device by the deterministic simulator. For a conversation with the oncologist: it never
// recommends a path and shows no survival or efficacy numbers.
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  addPath,
  keepDoorsOpen,
  MAX_PATHS,
  MIN_PATHS,
  parseTherapySeed,
  removePath,
  replacePath,
  STOP_CHOICES,
  DEFAULT_STOP_MONTHS,
  useCrossroads,
  usePatient,
  usePreferences,
  withTherapy,
  type CrossroadsScenario,
  type PathSpec,
} from '../../application';
import { Alert, Button, ButtonLink, EmptyState, Icon, TextField } from '../components';
import { CrossroadsTable } from '../components/crossroads/CrossroadsTable';
import { Narrative } from '../components/crossroads/Narrative';
import { PathCard } from '../components/crossroads/PathCard';
import { PathEditor } from '../components/crossroads/PathEditor';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { monthsText } from '../lib/crossroads';
import { formatDate } from '../lib/format';
import { PATHS } from '../routing/paths';

const TABLE_ID = 'crossroads-table';

export function CrossroadsPage() {
  const { t, language } = usePreferences();
  const { actions, counts, programs, state, isDemo, now } = usePatient();
  const cr = useCrossroads();
  const [paths, setPaths] = useState<readonly PathSpec[]>([]);
  const [months, setMonths] = useState<number>(DEFAULT_STOP_MONTHS);
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<'SAVED' | 'BRIEF' | null>(null);
  const loadingTrials = programs.length === 0 && counts.confirmed > 0;
  // Opened from Door Check: the drug the patient just checked is path A.
  const { state: routeState } = useLocation();
  const seed = useMemo(() => parseTherapySeed(routeState), [routeState]);

  // Start from sensible paths once the results are in (never a suggestion of what to choose).
  useEffect(() => {
    if (paths.length === 0 && cr.defaults.length > 0)
      setPaths(seed ? withTherapy(cr.defaults, seed) : cr.defaults);
  }, [cr.defaults, paths.length, seed]);

  const table = useMemo(() => cr.compare(paths, months), [cr, paths, months]);
  const span = useMemo(
    () =>
      Math.max(1, ...(table?.columns.flatMap((c) => c.outcome.timeline.map((e) => e.day)) ?? [1])),
    [table],
  );
  const demoDrug = isDemo ? paths.find((p) => p.kind === 'THERAPY' && p.label)?.label : undefined;
  const inBrief = state.crossroadsBrief !== undefined;

  const change = (next: readonly PathSpec[]) => {
    setNotice(null);
    setPaths(next);
  };
  const load = (s: CrossroadsScenario) => {
    setPaths(s.paths);
    setMonths(s.stopAfterMonths);
    setScenarioId(s.id);
    setName(s.name);
    setNotice(null);
  };
  const save = () => {
    const id = scenarioId ?? `s${Date.now().toString(36)}`;
    actions.saveCrossroads({
      id,
      name: name.trim(),
      savedAt: new Date().toISOString(),
      stopAfterMonths: months,
      paths,
    });
    setScenarioId(id);
    setNotice('SAVED');
  };

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('crossroads.eyebrow')}
        title={t('crossroads.title')}
        lede={t('crossroads.lede')}
      />
      <p className="crossroads-banner cluster cluster--sm" role="note">
        <Icon name="stethoscope" />
        <strong>{t('crossroads.conversation')}</strong>
      </p>

      {!cr.ready && !loadingTrials ? (
        <EmptyState
          icon="signpost"
          title={t('crossroads.emptyTitle')}
          body={t('crossroads.emptyBody')}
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
      ) : !cr.ready ? (
        <p role="status">{t('trials.loading')}</p>
      ) : (
        <>
          <section className="stack stack--md" aria-labelledby="crossroads-paths">
            <h2 id="crossroads-paths" className="title-lg">
              {t('crossroads.pathsTitle')}
            </h2>
            {demoDrug && (
              <p className="fine-print muted">{t('crossroads.demoStory', { drug: demoDrug })}</p>
            )}
            <div className="grid crossroads-grid">
              {paths.map((p, i) => (
                <PathEditor
                  key={`${i}-${p.kind}`}
                  letter={String.fromCharCode(65 + i)}
                  spec={p}
                  openTrials={cr.openTrials}
                  calendarTrials={cr.calendarTrials}
                  canRemove={paths.length > MIN_PATHS}
                  onChange={(s) => change(replacePath(paths, i, s))}
                  onRemove={() => change(removePath(paths, i))}
                />
              ))}
            </div>
            <div className="cluster cluster--sm">
              {paths.length < MAX_PATHS && (
                <Button
                  variant="secondary"
                  onClick={() => change(addPath(paths, { kind: 'WATCH' }))}
                >
                  <Icon name="plus" />
                  {t('crossroads.addPath')}
                </Button>
              )}
              <div className="field">
                <label className="field__label" htmlFor="crossroads-stop">
                  {t('crossroads.stop')}
                </label>
                <select
                  id="crossroads-stop"
                  className="field__input"
                  value={months}
                  onChange={(e) => {
                    setNotice(null);
                    setMonths(Number(e.target.value));
                  }}
                >
                  {STOP_CHOICES.map((m) => (
                    <option key={m} value={m}>
                      {monthsText(t, language, m)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {!table ? (
            <Alert>{t('crossroads.needTwo')}</Alert>
          ) : (
            <>
              <section className="stack stack--md" aria-labelledby="crossroads-compare">
                <h2 id="crossroads-compare" className="title-lg">
                  {t('crossroads.compareTitle')}
                </h2>
                <div className="grid crossroads-grid">
                  {table.columns.map((c) => (
                    <PathCard
                      key={c.letter}
                      column={c}
                      months={table.stopAfterMonths}
                      span={span}
                    />
                  ))}
                </div>
              </section>

              <Narrative table={table} tableId={TABLE_ID} />

              <section className="stack stack--sm" aria-labelledby="crossroads-table-title">
                <h2 id="crossroads-table-title" className="title-md">
                  {t('crossroads.tableTitle')}
                </h2>
                <CrossroadsTable table={table} id={TABLE_ID} />
                <p className="fine-print muted">{t('crossroads.travelNote')}</p>
              </section>

              <section className="card stack stack--sm" aria-labelledby="crossroads-keep">
                <h2 id="crossroads-keep" className="title-md">
                  {t('crossroads.keepTitle')}
                </h2>
                <TextField
                  label={t('crossroads.saveName')}
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                />
                <div className="cluster cluster--sm">
                  <Button variant="secondary" onClick={save}>
                    <Icon name="bookmark" />
                    {t('crossroads.save')}
                  </Button>
                  <Button
                    onClick={() => {
                      actions.setCrossroadsBrief(keepDoorsOpen(table, new Date().toISOString()));
                      setNotice('BRIEF');
                    }}
                  >
                    <Icon name="stethoscope" />
                    {t('crossroads.addToBrief')}
                  </Button>
                  {inBrief && (
                    <ButtonLink variant="ghost" to={PATHS.careBrief}>
                      {t('crossroads.openBrief')}
                    </ButtonLink>
                  )}
                </div>
                {notice && (
                  <p role="status">
                    {notice === 'SAVED' ? t('crossroads.saved') : t('crossroads.addedToBrief')}
                  </p>
                )}
              </section>
            </>
          )}

          {cr.scenarios.length > 0 && (
            <section className="stack stack--sm" aria-labelledby="crossroads-saved">
              <h2 id="crossroads-saved" className="title-md">
                {t('crossroads.savedTitle')}
              </h2>
              <ul className="stack stack--sm">
                {cr.scenarios.map((s) => {
                  const label =
                    s.name ||
                    t('crossroads.untitled', {
                      date: formatDate(language, s.savedAt, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }),
                    });
                  return (
                    <li key={s.id} className="card cluster cluster--sm crossroads-saved">
                      <span className="crossroads-saved__name">{label}</span>
                      <Button variant="secondary" onClick={() => load(s)}>
                        {t('crossroads.load')}
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={t('crossroads.delete', { name: label })}
                        onClick={() => actions.removeCrossroads(s.id)}
                      >
                        <Icon name="trash" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
      <p className="fine-print muted">{t('crossroads.notAdvice')}</p>
      <p className="fine-print muted">
        {t('crossroads.asOf', {
          date: formatDate(language, now, { day: 'numeric', month: 'long', year: 'numeric' }),
        })}
      </p>
    </PatientShell>
  );
}
