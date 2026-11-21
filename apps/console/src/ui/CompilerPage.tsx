import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompilerSettings, Outcome } from '../compile/worker';
import type { PipelineStats } from '../infra/stats';
import { copy } from './copy';
import { TriageCompileCard, type TriageCompileDeps } from './TriageCompileCard';

export interface CompilerPageDeps {
  readonly loadStats: () => Promise<PipelineStats>;
  readonly loadSettings: () => Promise<CompilerSettings>;
  readonly runIngest: () => Promise<{ enqueued: number }>;
  readonly revalidate: () => Promise<{ PUBLISH: number; REVIEW: number; STALE: number }>;
  readonly buildBundle: () => Promise<{ version: number; trials: number; gzipBytes: number }>;
  readonly compile: (
    s: CompilerSettings,
    signal: AbortSignal,
    onOutcome: (o: Outcome) => void,
  ) => Promise<void>;
  /** Daily Pulse: compile the triage program (absent in older wiring and tests). */
  readonly triage?: TriageCompileDeps;
}

type RunState = 'idle' | 'running' | 'stopping' | 'finished' | 'crashed';
type IngestState =
  { s: 'idle' } | { s: 'running' } | { s: 'done'; enqueued: number } | { s: 'failed' };
type ActionState = { s: 'idle' } | { s: 'running' } | { s: 'done'; text: string } | { s: 'failed' };

const LOG_SIZE = 50;

export function CompilerPage({ deps }: { deps: CompilerPageDeps }) {
  const [stats, setStats] = useState<PipelineStats | 'failed' | undefined>();
  const [settings, setSettings] = useState<CompilerSettings | undefined>();
  const [run, setRun] = useState<RunState>('idle');
  const [ingest, setIngest] = useState<IngestState>({ s: 'idle' });
  const [log, setLog] = useState<Outcome[]>([]);
  const [tally, setTally] = useState({ COMPILED: 0, SKIPPED: 0, FAILED: 0 });
  const [action, setAction] = useState<ActionState>({ s: 'idle' });
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    deps.loadStats().then(setStats, () => setStats('failed'));
  }, [deps]);

  useEffect(() => {
    refresh();
    void deps.loadSettings().then(setSettings);
    return () => abort.current?.abort();
  }, [deps, refresh]);

  const start = () => {
    if (settings === undefined) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setRun('running');
    deps
      .compile(settings, ctl.signal, (o) => {
        setLog((l) => [o, ...l].slice(0, LOG_SIZE));
        setTally((t) => ({ ...t, [o.kind]: t[o.kind] + 1 }));
      })
      .then(
        () => setRun(ctl.signal.aborted ? 'idle' : 'finished'),
        () => setRun('crashed'),
      )
      .finally(refresh);
  };

  const stop = () => {
    abort.current?.abort();
    setRun('stopping');
  };

  const startIngest = () => {
    setIngest({ s: 'running' });
    deps
      .runIngest()
      .then(
        (r) => setIngest({ s: 'done', enqueued: r.enqueued }),
        () => setIngest({ s: 'failed' }),
      )
      .finally(refresh);
  };

  const runAction = <T,>(work: () => Promise<T>, done: (r: T) => string) => {
    setAction({ s: 'running' });
    work()
      .then(
        (r) => setAction({ s: 'done', text: done(r) }),
        () => setAction({ s: 'failed' }),
      )
      .finally(refresh);
  };

  const busy = run === 'running' || run === 'stopping';

  return (
    <>
      <section className="card stack" aria-labelledby="stats-h">
        <div className="cluster spread">
          <h2 id="stats-h">{copy.stats.heading}</h2>
          <button className="btn quiet" onClick={refresh}>
            {copy.stats.refresh}
          </button>
        </div>
        {stats === 'failed' && (
          <p role="alert" className="alert">
            {copy.stats.failed}
          </p>
        )}
        {stats !== undefined && stats !== 'failed' && (
          <>
            <dl className="grid">
              {(['queued', 'candidates', 'reviewQueue', 'trials'] as const).map((k) => (
                <div key={k} className="stat">
                  <dt>{copy.stats[k]}</dt>
                  <dd>{stats[k].toLocaleString()}</dd>
                </div>
              ))}
            </dl>
            {stats.lastIngest && (
              <p className="muted">
                {copy.stats.lastIngest(
                  stats.lastIngest.seen,
                  stats.lastIngest.enqueued,
                  stats.lastIngest.complete,
                )}
              </p>
            )}
          </>
        )}
        <div className="cluster">
          <button className="btn quiet" onClick={startIngest} disabled={ingest.s === 'running'}>
            {ingest.s === 'running' ? copy.ingest.running : copy.ingest.run}
          </button>
          {ingest.s === 'done' && <p role="status">{copy.ingest.done(ingest.enqueued)}</p>}
          {ingest.s === 'failed' && (
            <p role="alert" className="alert">
              {copy.ingest.failed}
            </p>
          )}
        </div>
        <div className="cluster">
          <button
            className="btn quiet"
            disabled={action.s === 'running'}
            onClick={() =>
              runAction(deps.revalidate, (r) =>
                copy.actions.revalidated(r.PUBLISH, r.REVIEW, r.STALE),
              )
            }
          >
            {copy.actions.revalidate}
          </button>
          <button
            className="btn quiet"
            disabled={action.s === 'running'}
            onClick={() =>
              runAction(deps.buildBundle, (r) =>
                copy.actions.built(r.version, r.trials, Math.round(r.gzipBytes / 1024)),
              )
            }
          >
            {copy.actions.build}
          </button>
          {action.s === 'running' && <p role="status">{copy.loading}</p>}
          {action.s === 'done' && <p role="status">{action.text}</p>}
          {action.s === 'failed' && (
            <p role="alert" className="alert">
              {copy.actions.failed}
            </p>
          )}
        </div>
      </section>

      <section className="card stack" aria-labelledby="compiler-h">
        <h2 id="compiler-h">{copy.compiler.heading}</h2>
        {settings && (
          <p className="muted">
            {copy.compiler.settings(
              settings.model,
              settings.version,
              settings.rpm,
              settings.concurrency,
              settings.doubleCompile,
            )}
          </p>
        )}
        <div className="cluster">
          {!busy ? (
            <button className="btn" onClick={start} disabled={settings === undefined}>
              {copy.compiler.start}
            </button>
          ) : (
            <button className="btn" onClick={stop} disabled={run === 'stopping'}>
              {copy.compiler.stop}
            </button>
          )}
          <p role="status">
            {run === 'stopping'
              ? copy.compiler.stopping
              : copy.compiler[run === 'idle' ? 'idle' : run]}
          </p>
        </div>
        <p>{copy.compiler.counts(tally.COMPILED, tally.SKIPPED, tally.FAILED)}</p>
        {log.length > 0 && (
          <>
            <h3>{copy.compiler.logHeading}</h3>
            <ul className="log">
              {log.map((o, i) => (
                <li key={`${o.nctId}-${i}`} data-kind={o.kind}>
                  <span className="mono">{o.nctId}</span>{' '}
                  {o.kind === 'COMPILED'
                    ? copy.compiler.outcome.COMPILED(o.hard, o.soft, o.issues, o.agreement)
                    : o.kind === 'FAILED'
                      ? copy.compiler.outcome.FAILED(o.code)
                      : copy.compiler.outcome.SKIPPED}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {deps.triage && <TriageCompileCard deps={deps.triage} />}
    </>
  );
}
