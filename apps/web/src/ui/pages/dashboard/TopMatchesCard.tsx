import { Link } from 'react-router-dom';
import { usePatient, usePreferences } from '../../../application';
import { Icon } from '../../components';
import { Distance, GroupPill, PhaseText } from '../../components/patient/bits';
import { PATHS, trialPath } from '../../routing/paths';

/** The best-ranked possible matches, with group, phase and distance. Never "eligible" (I7). */
export function TopMatchesCard({ limit = 4 }: { limit?: number }) {
  const { t } = usePreferences();
  const { insights, programsById } = usePatient();
  const top = (insights?.results.trials ?? [])
    .filter((r) => r.group === 'POSSIBLE_MATCH' && programsById.has(r.nctId))
    .slice(0, limit);
  return (
    <section className="card widget" aria-labelledby="top-title">
      <header className="widget__head">
        <div>
          <h2 id="top-title" className="widget__title">
            {t('dash.topTitle')}
          </h2>
          <p className="widget__lede">{t('dash.topLede')}</p>
        </div>
        <Link to={PATHS.results} className="widget__more">
          {t('dash.viewAll')}
          <Icon name="arrow-right" className="icon--end" />
        </Link>
      </header>
      {top.length === 0 ? (
        <p className="widget__empty muted">{t('dash.topEmpty')}</p>
      ) : (
        <ul className="match-list">
          {top.map((r) => {
            const program = programsById.get(r.nctId);
            if (!program) return null;
            return (
              <li key={r.nctId}>
                <Link to={trialPath(r.nctId)} className="match-list__row">
                  <span className="match-list__top">
                    <GroupPill group={r.group} />
                    <span className="nct">{r.nctId}</span>
                  </span>
                  <span className="match-list__title">{program.title}</span>
                  <span className="match-list__meta">
                    <PhaseText phases={program.phase} />
                    <Distance km={r.distanceKm} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="fine-print">
        <Icon name="info" />
        {t('common.onlyTeam')}
      </p>
    </section>
  );
}
