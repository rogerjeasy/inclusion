import { useEffect, useState } from 'react';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import type { ReviewPort } from '../review/types';
import { CompilerPage, type CompilerPageDeps } from './CompilerPage';
import { copy } from './copy';
import { ReviewPage } from './ReviewPage';

export interface AppDeps {
  readonly auth: ConsoleAuth;
  readonly compiler: (uid: string) => CompilerPageDeps;
  readonly review: () => ReviewPort;
}

type Tab = 'compiler' | 'review';

export function App({ deps }: { deps: AppDeps }) {
  const [session, setSession] = useState<StaffSession>({ state: 'loading' });
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>('compiler');
  useEffect(() => deps.auth.watch(setSession), [deps.auth]);

  const signIn = () => {
    setError(false);
    deps.auth.signIn().catch(() => setError(true));
  };

  const staff = session.state === 'signedIn' ? session.staff : undefined;
  const isStaff = staff !== undefined && (staff.admin || staff.reviewer);
  // Reviewers see only the review queue; admins see both.
  const shown: Tab = staff?.admin ? tab : 'review';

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
      {staff?.admin && (
        <nav className="cluster tabs" aria-label="Console sections">
          {(['compiler', 'review'] as const).map((t) => (
            <button
              key={t}
              className="btn quiet"
              aria-current={shown === t ? 'page' : undefined}
              onClick={() => setTab(t)}
            >
              {copy.tabs[t]}
            </button>
          ))}
        </nav>
      )}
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
        {staff !== undefined && !isStaff && (
          <p role="alert" className="alert">
            {copy.noAccess(staff.email)}
          </p>
        )}
        {staff?.admin && shown === 'compiler' && <CompilerPage deps={deps.compiler(staff.uid)} />}
        {isStaff && shown === 'review' && <ReviewPage review={deps.review()} />}
      </main>
    </div>
  );
}
