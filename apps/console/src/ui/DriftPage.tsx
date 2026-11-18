// Compiler drift monitor (OPS-07): recent nights' comparisons for staff; for admins, the controls
// to pick today's sample and compile it again (each probe is one AI Logic call, capped).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DriftOutcome } from '../compile/drift';
import type { DriftReport } from '../drift/report';
import { copy } from './copy';

export interface DriftPageDeps {
  /** Remote Config drift_monitor_enabled. */
  readonly enabled: () => Promise<boolean>;
  readonly reports: () => Promise<readonly DriftReport[]>;
  /** How many probes are waiting today. */
  readonly waiting: () => Promise<number>;
  /** Admins only (undefined for reviewers). */
  readonly admin?: {
    readonly sample: () => Promise<{ sampled: number }>;
    readonly recompile: (
      signal: AbortSignal,
      onOutcome: (o: DriftOutcome) => void,
    ) => Promise<void>;
  };
}

type Load<T> = T | 'loading' | 'failed';
type Action =
  { s: 'idle' } | { s: 'busy'; label: string } | { s: 'done'; text: string } | { s: 'failed' };

export function DriftPage({ deps }: { deps: DriftPageDeps }) {
  const [enabled, setEnabled] = useState<boolean | undefined>();
  const [reports, setReports] = useState<Load<readonly DriftReport[]>>('loading');
  const [waiting, setWaiting] = useState(0);
  const [action, setAction] = useState<Action>({ s: 'idle' });
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    deps.enabled().then(setEnabled, () => setEnabled(false));
    deps.reports().then(setReports, () => setReports('failed'));
    deps.waiting().then(setWaiting, () => setWaiting(0));
  }, [deps]);
  useEffect(() => {
    refresh();
    return () => abort.current?.abort();
  }, [refresh]);

  const c = copy.drift;
  const admin = deps.admin;

  const sample = () => {
    if (admin === undefined) return;
    setAction({ s: 'busy', label: c.sampling });
    admin
      .sample()
      .then(
        (r) => setAction({ s: 'done', text: c.sampled(r.sampled) }),
        () => setAction({ s: 'failed' }),
      )
      .finally(refresh);
  };

  const recompile = () => {
    if (admin === undefined) return;
    const ctl = new AbortController();
    abort.current = ctl;
    const tally = { RECOMPILED: 0, SKIPPED: 0, FAILED: 0 };
    setAction({ s: 'busy', label: c.running });
    admin
      .recompile(ctl.signal, (o) => {
        tally[o.kind]++;
      })
      .then(
        () =>
          setAction({ s: 'done', text: c.finished(tally.RECOMPILED, tally.SKIPPED, tally.FAILED) }),
        () => setAction({ s: 'failed' }),
      )
      .finally(refresh);
  };

  return (
    <>
      <section className="card stack" aria-labelledby="drift-h">
        <h2 id="drift-h">{c.heading}</h2>
        <p className="muted">{c.help}</p>
        {enabled !== undefined && <p>{enabled ? c.on : c.off}</p>}
        {enabled === true && <p>{c.probes(waiting)}</p>}
        {admin !== undefined && enabled === true && (
          <div className="cluster">
            <button className="btn quiet" disabled={action.s === 'busy'} onClick={sample}>
              {c.sample}
            </button>
            {waiting > 0 && (
              <button className="btn" disabled={action.s === 'busy'} onClick={recompile}>
                {c.run(waiting)}
              </button>
            )}
          </div>
        )}
        {action.s === 'busy' && <p role="status">{action.label}</p>}
        {action.s === 'done' && <p role="status">{action.text}</p>}
        {action.s === 'failed' && (
          <p role="alert" className="alert">
            {c.failed}
          </p>
        )}
      </section>

      <section className="card stack" aria-labelledby="drift-reports-h">
        <h2 id="drift-reports-h">{c.reportsHeading}</h2>
        {reports === 'loading' && <p role="status">{copy.loading}</p>}
        {reports === 'failed' && (
          <p role="alert" className="alert">
            {c.failed}
          </p>
        )}
        {typeof reports === 'object' && reports.length === 0 && <p>{c.noReports}</p>}
        {typeof reports === 'object' &&
          reports.map((r) => (
            <details key={r.day} className="stack tight">
              <summary>
                <span className="mono">{r.day}</span>&nbsp;·&nbsp;
                {c.report(r.sampled, r.checked, r.drifted)}
                {r.meanAgreement !== undefined && <> · {c.mean(r.meanAgreement)}</>}
                {r.stale > 0 && <> · {c.stale(r.stale)}</>}
              </summary>
              <ul className="criteria">
                {r.items.map((i) => (
                  <li key={i.nctId}>
                    {i.drifted && <span className="flag">{c.changedFlag}</span>}
                    <span className="mono">
                      {i.stale ? c.staleItem(i.nctId) : c.item(i.nctId, i.agreement, i.changeCount)}
                    </span>
                    {i.changes.map((ch, n) => (
                      <span key={`${ch.criterionId}-${n}`} className="stack tight">
                        <span className="mono">{c.change(ch.criterionId, ch.kind, ch.rule)}</span>
                        {ch.before !== undefined && (
                          <span>
                            {c.before} <q className="span">{ch.before}</q>
                          </span>
                        )}
                        {ch.after !== undefined && (
                          <span>
                            {c.after} <q className="span">{ch.after}</q>
                          </span>
                        )}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          ))}
      </section>
    </>
  );
}
