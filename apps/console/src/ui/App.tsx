import { useEffect, useState } from 'react';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import { CompilerPage, type CompilerPageDeps } from './CompilerPage';
import { copy } from './copy';

export interface AppDeps {
  readonly auth: ConsoleAuth;
  readonly compiler: (uid: string) => CompilerPageDeps;
}

export function App({ deps }: { deps: AppDeps }) {
  const [session, setSession] = useState<StaffSession>({ state: 'loading' });
  const [error, setError] = useState(false);
  useEffect(() => deps.auth.watch(setSession), [deps.auth]);

  const signIn = () => {
    setError(false);
    deps.auth.signIn().catch(() => setError(true));
  };

  return (
    <div className="page">
      <header className="bar">
        <h1>{copy.title}</h1>
        {session.state === 'signedIn' && (
          <button className="btn quiet" onClick={() => void deps.auth.signOut()}>
            {copy.signOut}
          </button>
        )}
      </header>
      <main className="stack">
        {session.state === 'loading' && <p role="status">{copy.loading}</p>}
        {session.state === 'signedOut' && (
          <section className="card stack">
            <p>{copy.tagline}</p>
            <div>
              <button className="btn" onClick={signIn}>
                {copy.signIn}
              </button>
            </div>
            {error && (
              <p role="alert" className="alert">
                {copy.signInFailed}
              </p>
            )}
          </section>
        )}
        {session.state === 'signedIn' && !session.staff.admin && (
          <p role="alert" className="alert">
            {copy.noAccess(session.staff.email)}
          </p>
        )}
        {session.state === 'signedIn' && session.staff.admin && (
          <CompilerPage deps={deps.compiler(session.staff.uid)} />
        )}
      </main>
    </div>
  );
}
