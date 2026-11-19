// Saved trials (UX-07) and Compare (MAT-12). The choice lives in the URL (?ids=…), so the back
// button and a reload keep it; the saved list lives in the encrypted vault.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  compareCandidates,
  compareColumns,
  MAX_COMPARE,
  pickCompare,
  toggleCompare,
  usePatient,
  usePreferences,
  type CompareColumn,
} from '../../application';
import { Alert, Button, EmptyState, Icon } from '../components';
import { GroupPill, PageHeader, PhaseText } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { BURDEN_ITEMS, burdenValue } from '../lib/burden';
import { factLabel } from '../lib/facts';
import { formatDate, formatNumber } from '../lib/format';
import { PATHS, trialPath } from '../routing/paths';

/** Candidates shown before "Show more". */
const PREVIEW = 6;

function SavedList() {
  const { t } = usePreferences();
  const { state, programsById, insights, actions } = usePatient();
  const groups = new Map(insights?.results.trials.map((r) => [r.nctId, r.group]) ?? []);
  const saved = state.saved.filter((id) => programsById.has(id));
  return (
    <section className="card stack stack--sm" aria-labelledby="saved-title">
      <h2 id="saved-title" className="title-lg cluster cluster--sm">
        <Icon name="check" />
        {t('compare.savedTitle')}
      </h2>
      {saved.length === 0 ? (
        <EmptyState
          bare
          icon="bookmark"
          title={t('empty.savedTitle')}
          body={t('empty.savedBody')}
          actions={[
            { to: PATHS.results, icon: 'flask', label: t('empty.seeResults') },
            { to: PATHS.browse, icon: 'search', label: t('browse.nav') },
          ]}
        />
      ) : (
        <ul className="stack stack--sm">
          {saved.map((id) => {
            const p = programsById.get(id);
            const g = groups.get(id);
            return (
              <li key={id} className="saved-row">
                <div className="stack stack--sm saved-row__body">
                  <div className="cluster cluster--sm">
                    {g && <GroupPill group={g} />}
                    <span className="nct">{id}</span>
                  </div>
                  <Link to={trialPath(id)}>{p?.title}</Link>
                </div>
                <Button
                  variant="ghost"
                  aria-label={t('compare.remove', { id })}
                  onClick={() => actions.toggleSaved(id)}
                >
                  <Icon name="x" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Cell({ c, row }: { c: CompareColumn; row: string }) {
  const { t, language } = usePreferences();
  const n = (x: number) => formatNumber(language, x);
  switch (row) {
    case 'status':
      return c.group ? (
        <GroupPill group={c.group} />
      ) : (
        <span className="muted">{t('compare.notScreened')}</span>
      );
    case 'phase':
      return <PhaseText phases={c.phase} />;
    case 'distance':
      return c.nearestKm === null ? (
        <span className="muted">{t('common.noLocation')}</span>
      ) : (
        <>{t('common.km', { km: n(c.nearestKm) })}</>
      );
    case 'sites':
      return <>{n(c.recruitingSites)}</>;
    case 'rules':
      return c.group ? (
        <>{t('compare.rules', { pass: n(c.pass), open: n(c.open), fail: n(c.fail) })}</>
      ) : (
        <span className="muted">{t('compare.notScreened')}</span>
      );
    case 'open':
      return c.openFacts.length === 0 ? (
        <span className="muted">{t('compare.openNone')}</span>
      ) : (
        <ul className="bullets">
          {c.openFacts.slice(0, 5).map((f) => (
            <li key={f}>{factLabel(t, f)}</li>
          ))}
        </ul>
      );
    case 'updated':
      return c.lastUpdated ? (
        <span className="stack stack--sm">
          <span>
            {formatDate(language, c.lastUpdated, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </span>
          {c.stale && (
            <span className="cluster cluster--sm fine-print">
              <Icon name="alert" />
              {t('compare.stale')}
            </span>
          )}
        </span>
      ) : (
        <span className="muted">{t('compare.notStated')}</span>
      );
    default: {
      const b = c.burden[row];
      return b ? (
        <>{burdenValue(t, language, b.value)}</>
      ) : (
        <span className="muted">{t('burden.notStated')}</span>
      );
    }
  }
}

function CompareTable({ columns }: { columns: readonly CompareColumn[] }) {
  const { t, language } = usePreferences();
  const rows: { id: string; label: string }[] = [
    { id: 'status', label: t('compare.rowStatus') },
    { id: 'phase', label: t('compare.rowPhase') },
    { id: 'distance', label: t('compare.rowDistance') },
    { id: 'sites', label: t('compare.rowSites') },
    { id: 'rules', label: t('compare.rowRules') },
    { id: 'open', label: t('compare.rowOpen') },
    ...BURDEN_ITEMS.map((item) => ({ id: item, label: t(`burden.${item}`) })),
    { id: 'updated', label: t('compare.rowUpdated') },
  ];
  return (
    <div className="scroll-x card compare-card">
      <table className="compare-table">
        <caption className="visually-hidden">
          {t('compare.caption', { count: formatNumber(language, columns.length) })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t('compare.feature')}</th>
            {columns.map((c) => (
              <th key={c.nctId} scope="col">
                <span className="stack stack--sm">
                  <span className="nct">{c.nctId}</span>
                  <Link to={trialPath(c.nctId)}>{c.title}</Link>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.label}</th>
              {columns.map((c) => (
                <td key={c.nctId}>
                  <Cell c={c} row={r.id} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ComparePage() {
  const { t, language } = usePreferences();
  const { state, programsById, insights, now } = usePatient();
  const [params, setParams] = useSearchParams();
  const results = insights?.results ?? null;

  const chosen = useMemo(
    () => pickCompare((params.get('ids') ?? '').split(',').filter(Boolean), programsById),
    [params, programsById],
  );
  const candidates = useMemo(
    () => compareCandidates(state.saved, results, programsById).slice(0, 20),
    [state.saved, results, programsById],
  );
  const groups = new Map(results?.trials.map((r) => [r.nctId, r.group]) ?? []);
  const columns = useMemo(
    () => compareColumns(chosen, programsById, results, state.travel, now),
    [chosen, programsById, results, state.travel, now],
  );
  const toggle = (id: string) => {
    const next = toggleCompare(chosen, id);
    setParams(next.length > 0 ? { ids: next.join(',') } : {}, { replace: true });
  };
  const max = formatNumber(language, MAX_COMPARE);
  const [showAll, setShowAll] = useState(false);
  const visible =
    showAll || candidates.length <= PREVIEW
      ? candidates
      : [...chosen, ...candidates.filter((id) => !chosen.includes(id))].slice(
          0,
          Math.max(PREVIEW, chosen.length),
        );

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('compare.eyebrow')}
        title={t('compare.title')}
        lede={t('compare.lede')}
      />
      <SavedList />

      <section className="stack stack--sm" aria-labelledby="pick-title">
        <h2 id="pick-title" className="title-lg">
          {t('compare.pickTitle')}
        </h2>
        {candidates.length === 0 ? (
          <EmptyState
            bare
            icon="flask"
            body={t('empty.pickBody')}
            actions={[{ to: PATHS.results, icon: 'flask', label: t('empty.checkTrials') }]}
          />
        ) : (
          <fieldset className="stack stack--sm compare-pick">
            <legend className="muted">{t('compare.pickHelp', { max })}</legend>
            <ul className="grid compare-pick__grid">
              {visible.map((id) => {
                const on = chosen.includes(id);
                const full = !on && chosen.length >= MAX_COMPARE;
                const g = groups.get(id);
                return (
                  <li key={id}>
                    <label className={`option-card${on ? ' option-card--on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={full}
                        onChange={() => toggle(id)}
                      />
                      <span className="stack stack--sm">
                        <span className="cluster cluster--sm">
                          {g && <GroupPill group={g} />}
                          <span className="nct">{id}</span>
                          {state.saved.includes(id) && (
                            <span className="chip">
                              <Icon name="check" />
                              {t('results.saved')}
                            </span>
                          )}
                        </span>
                        <span>{programsById.get(id)?.title}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {candidates.length > PREVIEW && (
              <div>
                <Button
                  variant="ghost"
                  aria-expanded={showAll}
                  onClick={() => setShowAll((s) => !s)}
                >
                  {showAll
                    ? t('compare.showLess')
                    : t('compare.showMore', {
                        count: formatNumber(language, candidates.length - visible.length),
                      })}
                </Button>
              </div>
            )}
            {chosen.length >= MAX_COMPARE && (
              <p className="fine-print muted" role="status">
                {t('compare.pickFull', { max })}
              </p>
            )}
          </fieldset>
        )}
      </section>

      <section className="stack stack--sm" aria-labelledby="table-title">
        <h2 id="table-title" className="title-lg">
          {t('compare.tableTitle')}
        </h2>
        <p className="cluster cluster--sm">
          <Icon name="info" />
          <strong>{t('common.onlyTeam')}</strong>
        </p>
        {columns.length < 2 ? (
          <Alert>{t('compare.needTwo')}</Alert>
        ) : (
          <CompareTable columns={columns} />
        )}
      </section>
    </PatientShell>
  );
}
