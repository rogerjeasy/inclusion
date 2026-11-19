// The public Criteria Pressure Map (ECO-02): no account needed. Shows debiased, suppressed
// estimates of which kinds of rule block people most, and how the privacy works.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  estimatePressure,
  PRESSURE_CATEGORIES,
  PRESSURE_MIN_REPORTS,
  truthProbability,
  useFeature,
  usePreferences,
  type PressureMap,
  type PressurePort,
} from '../../application';
import { Alert, AppShell, Icon, PageStatus } from '../components';
import { PageHeader } from '../components/patient/bits';
import { TurnedOff } from '../components/TurnedOff';
import { formatNumber, pluralOf } from '../lib/format';
import { PATHS } from '../routing/paths';

const HOW = ['how1', 'how2', 'how3', 'how4', 'how5'] as const;

export function PressurePage({ pressure }: { pressure: PressurePort }) {
  const { t, language } = usePreferences();
  const [map, setMap] = useState<PressureMap | null | 'ERROR'>(null);
  const enabled = useFeature('pressure_map');
  const n = (x: number) => formatNumber(language, x);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void pressure.totals().then((counts) => {
      if (live) setMap(counts === null ? 'ERROR' : estimatePressure(counts));
    });
    return () => {
      live = false;
    };
  }, [pressure, enabled]);

  return (
    <AppShell variant="site">
      <div className="stack stack--lg page">
        <PageHeader
          eyebrow={t('pressure.eyebrow')}
          title={t('pressure.title')}
          lede={t('pressure.lede')}
        />
        <section
          className="card stack stack--sm"
          aria-labelledby="chart-title"
          aria-busy={map === null}
        >
          <h2 id="chart-title" className="title-lg">
            {t('pressure.chartTitle')}
          </h2>
          {!enabled && <TurnedOff />}
          {enabled && map === null && <PageStatus />}
          {map === 'ERROR' && <Alert tone="error">{t('pressure.unavailable')}</Alert>}
          {map !== null && map !== 'ERROR' && (
            <>
              <p className="muted">{t('pressure.reports', { count: n(map.reports) })}</p>
              {!map.enough ? (
                <Alert>{t('pressure.notEnough', { min: n(PRESSURE_MIN_REPORTS) })}</Alert>
              ) : (
                <ul className="stack stack--sm pressure-list">
                  {map.categories.map((c) => {
                    const pct = Math.round(c.share * 100);
                    return (
                      <li key={c.category} className="stack stack--sm">
                        <div className="cluster cluster--between">
                          <strong>{t(`pressure.categories.${c.category}`)}</strong>
                          <span className="muted">{t('pressure.share', { share: n(pct) })}</span>
                        </div>
                        <progress className="progress" max={100} value={pct}>
                          {pct}%
                        </progress>
                      </li>
                    );
                  })}
                </ul>
              )}
              {map.enough && map.suppressed > 0 && (
                <p className="fine-print muted">
                  {t(
                    pluralOf(language, map.suppressed) === 'one'
                      ? 'pressure.suppressedOne'
                      : 'pressure.suppressedOther',
                    {
                      count: n(map.suppressed),
                    },
                  )}
                </p>
              )}
            </>
          )}
        </section>

        <section className="card stack stack--sm" aria-labelledby="how-title">
          <h2 id="how-title" className="title-lg cluster cluster--sm">
            <Icon name="shield" />
            {t('pressure.howTitle')}
          </h2>
          <ul className="checklist">
            {HOW.map((k) => (
              <li key={k}>
                <Icon name="check" />
                <span>{t(`pressure.${k}`, { p: n(Math.round(truthProbability() * 100)) })}</span>
              </li>
            ))}
          </ul>
          <p className="fine-print muted">
            {t('pressure.method', { k: n(PRESSURE_CATEGORIES.length) })}
          </p>
        </section>
        <div>
          <Link to={PATHS.home}>{t('pressure.back')}</Link>
        </div>
      </div>
    </AppShell>
  );
}
