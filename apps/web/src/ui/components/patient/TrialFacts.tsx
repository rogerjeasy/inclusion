// The public parts of a trial page (TRI-03, TRI-04, TRI-07): phase, Burden Profile and sites.
// Shared by the workspace's trial page and the public one (TRI-09), which needs no session.
import { haversineKm, usePreferences, type CriteriaProgram, type Site } from '../../../application';
import { BURDEN_ITEMS, burdenValue } from '../../lib/burden';
import { tDynamic } from '../../lib/facts';
import { formatNumber } from '../../lib/format';
import { PhaseText } from './bits';

export function PhaseCard({ program }: { program: CriteriaProgram }) {
  const { t } = usePreferences();
  return (
    <section className="card stack stack--sm" aria-labelledby="phase-title">
      <h2 id="phase-title" className="title-lg">
        {t('trial.phase')}: <PhaseText phases={program.phase} />
      </h2>
      {program.phase.map((p) => (
        <p key={p} className="muted">
          {tDynamic(t, `phaseHelp.${p}`, '')}
        </p>
      ))}
    </section>
  );
}

export function BurdenCard({ program }: { program: CriteriaProgram }) {
  const { t } = usePreferences();
  const byItem = new Map(program.burden.map((b) => [b.item, b]));
  return (
    <section className="card stack stack--sm" aria-labelledby="burden-title">
      <h2 id="burden-title" className="title-lg">
        {t('trial.burden')}
      </h2>
      <dl className="burden">
        {BURDEN_ITEMS.map((item) => {
          const b = byItem.get(item);
          return (
            <div key={item} className="burden__item">
              <dt>{t(`burden.${item}`)}</dt>
              <dd>
                {b ? (
                  <>
                    {burdenValue(t, b.value)}{' '}
                    <span className="fine-print muted">({t('burden.asStated')})</span>
                  </>
                ) : (
                  <span className="muted">{t('burden.notStated')}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export interface SiteWithDistance {
  readonly s: Site;
  readonly i: number;
  readonly km: number | null;
}

/** Recruiting sites first, then the nearest, at most `max`. Distances only with a location. */
export function sortSites(
  program: CriteriaProgram,
  near: { readonly lat: number; readonly lon: number } | null,
  max = 8,
): SiteWithDistance[] {
  return program.sites
    .map((s, i) => ({ s, i, km: near ? haversineKm(near.lat, near.lon, s.lat, s.lon) : null }))
    .sort(
      (a, b) =>
        Number(b.s.status === 'RECRUITING') - Number(a.s.status === 'RECRUITING') ||
        (a.km ?? 0) - (b.km ?? 0),
    )
    .slice(0, max);
}

export function SiteCards({
  sites,
  nearest,
}: {
  sites: readonly SiteWithDistance[];
  nearest: boolean;
}) {
  const { t, language } = usePreferences();
  return (
    <section className="stack stack--sm" aria-labelledby="sites-title">
      <h2 id="sites-title" className="title-lg">
        {nearest ? t('trial.sitesNearest') : t('trial.sites')}
      </h2>
      <ul className="grid sites-grid">
        {sites.map(({ s, i, km }) => (
          <li key={i} className="card stack stack--sm">
            <strong>{s.facility}</strong>
            <span className="muted">
              {s.city}
              {s.state ? `, ${s.state}` : ''}
            </span>
            <span className="chip">{t(`trial.siteStatus.${s.status}`)}</span>
            {km !== null && (
              <span className="fine-print">
                {t('common.km', { km: formatNumber(language, Math.round(km)) })}
              </span>
            )}
            {s.contact?.phone && (
              <a href={`tel:${s.contact.phone.replace(/[^\d+]/g, '')}`}>{s.contact.phone}</a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
