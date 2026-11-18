// Content-free routing telemetry (PRV-13) and the impact counters (ECO-04), for staff.
import { useCallback, useEffect, useState } from 'react';
import {
  AVAILABILITY,
  BUCKETS,
  IMPACT_EVENTS,
  type ImpactSummary,
  type TelemetrySummary,
} from '../usage/summary';
import { copy } from './copy';

export interface UsagePort {
  telemetry(): Promise<TelemetrySummary>;
  impact(): Promise<ImpactSummary>;
}

type Load<T> = T | 'loading' | 'failed';
const fmt = (n: number) => n.toLocaleString('en');

export function UsagePage({ usage }: { usage: UsagePort }) {
  const [telemetry, setTelemetry] = useState<Load<TelemetrySummary>>('loading');
  const [impact, setImpact] = useState<Load<ImpactSummary>>('loading');

  const refresh = useCallback(() => {
    setTelemetry('loading');
    setImpact('loading');
    usage.telemetry().then(setTelemetry, () => setTelemetry('failed'));
    usage.impact().then(setImpact, () => setImpact('failed'));
  }, [usage]);
  useEffect(refresh, [refresh]);

  const c = copy.usage;
  return (
    <>
      <section className="card stack" aria-labelledby="usage-h">
        <div className="cluster spread">
          <h2 id="usage-h">{c.heading}</h2>
          <button className="btn quiet" onClick={refresh}>
            {c.refresh}
          </button>
        </div>
        <p className="muted">{c.help}</p>
        {telemetry === 'loading' && <p role="status">{copy.loading}</p>}
        {telemetry === 'failed' && (
          <p role="alert" className="alert">
            {c.failed}
          </p>
        )}
        {typeof telemetry === 'object' && telemetry.rows.length === 0 && <p>{c.empty}</p>}
        {typeof telemetry === 'object' && telemetry.rows.length > 0 && (
          <>
            {telemetry.firstDay !== undefined && telemetry.lastDay !== undefined && (
              <p>{c.range(telemetry.firstDay, telemetry.lastDay, telemetry.events)}</p>
            )}
            <div className="scroll-x">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">{c.columns.where}</th>
                    <th scope="col">{c.columns.calls}</th>
                    <th scope="col">{c.columns.device}</th>
                    <th scope="col">{c.columns.cloud}</th>
                    <th scope="col">{c.columns.rules}</th>
                    <th scope="col">{c.columns.fallbacks}</th>
                    <th scope="col">{c.columns.latency}</th>
                  </tr>
                </thead>
                <tbody>
                  {telemetry.rows.map((r) => (
                    <tr key={`${r.platform}-${r.feature}`}>
                      <th scope="row" className="mono">
                        {r.platform} · {r.feature}
                      </th>
                      <td>{fmt(r.calls)}</td>
                      <td>{fmt(r.routes.ON_DEVICE)}</td>
                      <td>{fmt(r.routes.IN_CLOUD)}</td>
                      <td>{fmt(r.routes.RULES_ONLY)}</td>
                      <td>
                        {r.fallbacks.length === 0
                          ? c.none
                          : r.fallbacks.map((f) => `${f.reason} ${fmt(f.count)}`).join(', ')}
                      </td>
                      <td>{BUCKETS.map((b) => fmt(r.latency[b])).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {telemetry.availability.length > 0 && (
              <>
                <h3>{c.availabilityHeading}</h3>
                <div className="scroll-x">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">{c.availabilityColumns.platform}</th>
                        {AVAILABILITY.map((a) => (
                          <th key={a} scope="col">
                            {c.availabilityColumns[a]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {telemetry.availability.map((r) => (
                        <tr key={r.platform}>
                          <th scope="row" className="mono">
                            {r.platform}
                          </th>
                          {AVAILABILITY.map((a) => (
                            <td key={a}>{fmt(r.counts[a])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </section>

      <section className="card stack" aria-labelledby="impact-h">
        <h2 id="impact-h">{c.impactHeading}</h2>
        <p className="muted">{c.impactHelp}</p>
        {impact === 'loading' && <p role="status">{copy.loading}</p>}
        {impact === 'failed' && (
          <p role="alert" className="alert">
            {c.impactFailed}
          </p>
        )}
        {typeof impact === 'object' && (
          <>
            <dl className="grid">
              {IMPACT_EVENTS.map((e) => (
                <div key={e} className="stat">
                  <dt>{c.events[e]}</dt>
                  <dd>{fmt(impact.totals[e])}</dd>
                  <dt>
                    {c.demo}: {fmt(impact.demo[e])}
                  </dt>
                </div>
              ))}
            </dl>
            {impact.updatedOn !== undefined && (
              <p className="muted">{c.updatedOn(impact.updatedOn)}</p>
            )}
            {impact.daily.length > 0 && (
              <>
                <h3>{c.dailyHeading}</h3>
                <div className="scroll-x">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">{c.day}</th>
                        {IMPACT_EVENTS.map((e) => (
                          <th key={e} scope="col">
                            {c.events[e]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {impact.daily.map((d) => (
                        <tr key={d.day}>
                          <th scope="row" className="mono">
                            {d.day}
                          </th>
                          {IMPACT_EVENTS.map((e) => (
                            <td key={e}>{fmt(d.counts[e])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
