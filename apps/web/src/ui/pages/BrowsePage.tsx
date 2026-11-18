// Browse without records (TRI-09): every compiled trial, filtered on the device. The filters live
// in the URL so the back button and a reload keep them; nothing is stored or sent.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BROWSE_CANCERS,
  BROWSE_PHASES,
  browseParams,
  browseTrials,
  groupFamilies,
  parseBrowse,
  usePatient,
  usePreferences,
  type BrowseFilters,
  type BrowseItem,
} from '../../application';
import { Alert, Button, Icon, SelectField } from '../components';
import { Distance, GroupPill, PageHeader, PhaseText } from '../components/patient/bits';
import { FamilyRow } from '../components/patient/FamilyRow';
import { PatientShell } from '../components/patient/PatientShell';
import { burdenValue } from '../lib/burden';
import { tDynamic } from '../lib/facts';
import { formatNumber } from '../lib/format';
import { PATHS, trialPath } from '../routing/paths';

const PAGE = 20;
const DISTANCES = [50, 100, 250, 500, 1000] as const;
const STALE_MS = 365 * 86_400_000;

function BrowseRow({ item }: { item: BrowseItem }) {
  const { t, language } = usePreferences();
  const { insights, state, now } = usePatient();
  const p = item.program;
  const group = insights?.results.trials.find((r) => r.nctId === p.nctId)?.group;
  const burden = new Map(p.burden.map((b) => [b.item, b.value]));
  const stale =
    p.lastUpdated !== undefined && Date.parse(now) - Date.parse(p.lastUpdated) > STALE_MS;
  return (
    <li className="trial-row card">
      <div className="stack stack--sm">
        <div className="cluster cluster--between">
          <span className="cluster cluster--sm">
            {group && <GroupPill group={group} />}
            {p.scope.map((s) => (
              <span key={s} className="chip">
                {tDynamic(t, `values.${s}`, s)}
              </span>
            ))}
          </span>
          <span className="nct">{p.nctId}</span>
        </div>
        <h2 className="trial-row__title">
          <Link to={trialPath(p.nctId)}>{p.title}</Link>
        </h2>
        <p className="muted trial-row__summary">{p.plainSummary}</p>
        <div className="cluster cluster--sm trial-row__meta">
          <PhaseText phases={p.phase} />
          {state.travel && <Distance km={item.nearestKm} />}
          <span>{t('browse.sites', { count: formatNumber(language, item.recruitingSites) })}</span>
          {burden.get('PLACEBO') && (
            <span className="chip">
              {t('burden.PLACEBO')}: {burdenValue(t, burden.get('PLACEBO') as string)}
            </span>
          )}
          {burden.get('NEW_BIOPSY') && (
            <span className="chip">
              {t('burden.NEW_BIOPSY')}: {burdenValue(t, burden.get('NEW_BIOPSY') as string)}
            </span>
          )}
          {stale && (
            <span className="chip">
              <Icon name="alert" />
              {t('browse.stale')}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

export function BrowsePage() {
  const { t, language } = usePreferences();
  const { programs, state } = usePatient();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseBrowse(params), [params]);
  const [shown, setShown] = useState(PAGE);
  const n = (x: number) => formatNumber(language, x);

  const near = useMemo(
    () => (state.travel ? { lat: state.travel.lat, lon: state.travel.lon } : null),
    [state.travel],
  );
  const items = useMemo(
    () => browseTrials(programs, near ? filters : { ...filters, withinKm: null }, near),
    [programs, filters, near],
  );
  const set = (patch: Partial<BrowseFilters>) => {
    setShown(PAGE);
    setParams(browseParams({ ...filters, ...patch }), { replace: true });
  };
  const filtered = Object.keys(browseParams(filters)).length > 0;

  return (
    <PatientShell>
      <PageHeader eyebrow={t('browse.eyebrow')} title={t('browse.title')} lede={t('browse.lede')} />
      {programs.length === 0 ? (
        <Alert>{t('browse.noTrials')}</Alert>
      ) : (
        <>
          <form className="card stack stack--sm" role="search" onSubmit={(e) => e.preventDefault()}>
            <div className="field">
              <label className="field__label" htmlFor="browse-q">
                {t('browse.search')}
              </label>
              <input
                id="browse-q"
                type="search"
                className="field__input"
                placeholder={t('browse.searchHint')}
                value={filters.query}
                onChange={(e) => set({ query: e.target.value })}
              />
            </div>
            <div className="grid browse-filters">
              <SelectField
                label={t('browse.cancer')}
                value={filters.cancer ?? ''}
                options={[
                  { value: '', label: t('browse.anyCancer') },
                  ...BROWSE_CANCERS.map((c) => ({ value: c, label: t(`values.${c}`) })),
                ]}
                onChange={(v) => set({ cancer: v === '' ? null : v })}
              />
              <SelectField
                label={t('browse.phase')}
                value={filters.phase ?? ''}
                options={[
                  { value: '', label: t('browse.anyPhase') },
                  ...BROWSE_PHASES.map((p) => ({ value: p, label: t(`phases.${p}`) })),
                ]}
                onChange={(v) => set({ phase: v === '' ? null : v })}
              />
              <SelectField
                label={t('browse.distance')}
                value={filters.withinKm === null ? '' : String(filters.withinKm)}
                disabled={!state.travel}
                options={[
                  { value: '', label: t('browse.anywhere') },
                  ...DISTANCES.map((km) => ({
                    value: String(km),
                    label: t('browse.withinKm', { km: n(km) }),
                  })),
                ]}
                onChange={(v) => set({ withinKm: v === '' ? null : Number(v) })}
              />
              <SelectField
                label={t('browse.sort')}
                value={filters.sort}
                options={[
                  { value: 'UPDATED', label: t('browse.sortUpdated') },
                  ...(state.travel
                    ? [{ value: 'DISTANCE' as const, label: t('browse.sortDistance') }]
                    : []),
                  { value: 'PHASE', label: t('browse.sortPhase') },
                ]}
                onChange={(v) => set({ sort: v })}
              />
            </div>
            <fieldset className="stack stack--sm browse-burden">
              <legend className="field__label">{t('browse.burden')}</legend>
              <div className="cluster cluster--sm">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={filters.noPlacebo}
                    onChange={(e) => set({ noPlacebo: e.target.checked })}
                  />
                  <span>{t('browse.noPlacebo')}</span>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={filters.noNewBiopsy}
                    onChange={(e) => set({ noNewBiopsy: e.target.checked })}
                  />
                  <span>{t('browse.noBiopsy')}</span>
                </label>
              </div>
            </fieldset>
            {!state.travel && (
              <p className="fine-print cluster cluster--sm">
                <Icon name="map-pin" />
                <span>{t('browse.noLocation')}</span>
                <Link to={`${PATHS.facts}#travel`}>{t('browse.setLocation')}</Link>
              </p>
            )}
          </form>

          <div className="cluster cluster--between" role="status">
            <p>
              <strong>{t('browse.count', { count: n(items.length) })}</strong>{' '}
              <span className="muted">{t('browse.of', { total: n(programs.length) })}</span>
            </p>
            {filtered && (
              <Button variant="ghost" onClick={() => set(parseBrowse(new URLSearchParams()))}>
                <Icon name="x" />
                {t('browse.reset')}
              </Button>
            )}
          </div>

          {items.length === 0 ? (
            <Alert>{t('browse.none')}</Alert>
          ) : (
            <ul className="stack stack--sm">
              {groupFamilies(items.slice(0, shown), (i) => i.program.family).map((row) =>
                row.kind === 'single' ? (
                  <BrowseRow key={row.item.program.nctId} item={row.item} />
                ) : (
                  <FamilyRow
                    key={row.family.id}
                    family={row.family}
                    count={row.items.length}
                    level={2}
                  >
                    {row.items.map((item) => (
                      <BrowseRow key={item.program.nctId} item={item} />
                    ))}
                  </FamilyRow>
                ),
              )}
            </ul>
          )}
          {items.length > shown && (
            <div>
              <Button variant="secondary" onClick={() => setShown((s) => s + PAGE)}>
                {t('browse.more', { count: n(Math.min(PAGE, items.length - shown)) })}
              </Button>
            </div>
          )}
          <p className="cluster cluster--sm">
            <Icon name="info" />
            <strong>{t('common.onlyTeam')}</strong>
          </p>
        </>
      )}
    </PatientShell>
  );
}
