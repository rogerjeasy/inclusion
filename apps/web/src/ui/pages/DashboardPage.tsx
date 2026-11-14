import { useNavigate } from 'react-router-dom';
import { useAuthActions, useSession } from '../../application';
import { Alert, AppShell, Button, ButtonLink, DemoButton } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { PATHS } from '../routing/paths';

export function DashboardPage() {
  const session = useSession();
  const auth = useAuthActions();
  const navigate = useNavigate();
  const { run, busy, error } = useAsyncAction();
  const isDemo = session.status === 'demo';

  const signOut = async () => {
    if (await run(() => auth.signOut())) navigate(PATHS.home, { replace: true });
  };

  return (
    <AppShell
      actions={
        <Button variant="ghost" busy={busy} onClick={signOut}>
          {isDemo ? 'End demo' : 'Sign out'}
        </Button>
      }
    >
      <div className="stack stack--lg">
        {isDemo && (
          <Alert>
            <div className="cluster cluster--between">
              <span>
                <strong>Demo</strong> · You’re seeing a synthetic patient. This demo is private to
                you and isn’t saved to an account.
              </span>
              <div className="cluster">
                <DemoButton label="Restart demo" variant="secondary" />
                <ButtonLink to={PATHS.createAccount} variant="ghost">
                  Create an account
                </ButtonLink>
              </div>
            </div>
          </Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <section className="stack">
          <span className="eyebrow">Dashboard</span>
          <h1 className="title-xl">
            {session.status === 'account' && session.displayName
              ? `Welcome, ${session.displayName}`
              : 'Welcome'}
          </h1>
          <p className="lede">Your possible trial matches will appear here.</p>
        </section>
      </div>
    </AppShell>
  );
}
