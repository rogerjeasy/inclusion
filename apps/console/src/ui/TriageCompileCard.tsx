// Daily Pulse: compile a new triage-program-1 revision from the public sources the apps ship with.
import { useState } from 'react';
import type { TriageCompileOutcome } from '../compile/triage';
import { copy } from './copy';

export interface TriageCompileDeps {
  /** One compile pass; resolves with what happened (never throws for a model error). */
  readonly compile: () => Promise<TriageCompileOutcome>;
  readonly shippedRevision: number;
  readonly sources: number;
}

export function TriageCompileCard({ deps }: { deps: TriageCompileDeps }) {
  const [state, setState] = useState<'idle' | 'running' | TriageCompileOutcome | 'crashed'>('idle');
  const run = () => {
    setState('running');
    deps.compile().then(setState, () => setState('crashed'));
  };
  return (
    <section className="card stack" aria-labelledby="triage-h">
      <h2 id="triage-h">{copy.triage.heading}</h2>
      <p className="muted">{copy.triage.lede(deps.shippedRevision, deps.sources)}</p>
      <div className="cluster">
        <button className="btn" onClick={run} disabled={state === 'running'}>
          {state === 'running' ? copy.triage.running : copy.triage.run}
        </button>
      </div>
      {typeof state === 'object' && state.kind === 'WRITTEN' && (
        <p role="status">{copy.triage.written(state.revision, state.rules)}</p>
      )}
      {typeof state === 'object' && state.kind === 'REJECTED' && (
        <div role="alert" className="alert">
          <p>{copy.triage.rejected}</p>
          <ul>
            {state.failures.slice(0, 10).map((f, i) => (
              <li key={i} className="mono">
                {f.gate} {f.code} {f.detail ?? ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      {typeof state === 'object' && state.kind === 'FAILED' && (
        <p role="alert" className="alert">
          {copy.triage.failed(state.code)}
        </p>
      )}
      {state === 'crashed' && (
        <p role="alert" className="alert">
          {copy.triage.failed('SDK')}
        </p>
      )}
    </section>
  );
}
