import { useEffect, useState } from 'react';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import type { ReportsPort, ReviewPort } from '../review/types';
import { CompilerPage, type CompilerPageDeps } from './CompilerPage';
import { copy } from './copy';
import { DriftPage, type DriftPageDeps } from './DriftPage';
import { ReviewPage } from './ReviewPage';
import { UsagePage, type UsagePort } from './UsagePage';

export interface AppDeps {
  readonly auth: ConsoleAuth;
  readonly compiler: (uid: string) => CompilerPageDeps;
  readonly review: () => ReviewPort;
  readonly reports: () => ReportsPort;
  readonly usage: () => UsagePort;
  /** `admin` adds the controls that spend AI calls. */
  readonly drift: (uid: string, admin: boolean) => DriftPageDeps;
}

type Tab = 'compiler' | 'review' | 'drift' | 'usage';
const ADMIN_TABS: readonly Tab[] = ['compiler', 'review', 'drift', 'usage'];
// Reviewers read the queue, the drift reports and the counters; only admins compile.
const REVIEWER_TABS: readonly Tab[] = ['review', 'drift', 'usage'];

export function App({ deps }: { deps: AppDeps }) {
  const [session, setSession] = useState<StaffSession>({ state: 'loading' });
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab | undefined>();
  useEffect(() => deps.auth.watch(setSession), [deps.auth]);

  const signIn = () => {
    setError(false);
    deps.auth.signIn().catch(() => setError(true));
  };

  const staff = session.state === 'signedIn' ? session.staff : undefined;
  const isStaff = staff !== undefined && (staff.admin || staff.reviewer);
  const tabs = staff?.admin ? ADMIN_TABS : REVIEWER_TABS;
  const shown: Tab = tab !== undefined && tabs.includes(tab) ? tab : (tabs[0] ?? 'review');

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
      {isStaff && (
        <nav className="cluster tabs" aria-label="Console sections">
          {tabs.map((t) => (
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
        {isStaff && shown === 'review' && (
          <ReviewPage review={deps.review()} reports={deps.reports()} />
        )}
        {isStaff && shown === 'drift' && <DriftPage deps={deps.drift(staff.uid, staff.admin)} />}
        {isStaff && shown === 'usage' && <UsagePage usage={deps.usage()} />}
      </main>
    </div>
  );
}
