import { useNavigate } from 'react-router-dom';
import { useAuthActions, useSession, useT } from '../../application';
import { Alert, AppShell, Button, ButtonLink, DemoButton } from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { PATHS } from '../routing/paths';

export function DashboardPage() {
  const t = useT();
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
          {isDemo ? t('demo.end') : t('auth.signOut')}
        </Button>
      }
    >
      <div className="stack stack--lg">
        {isDemo && (
          <Alert>
            <div className="cluster cluster--between">
              <span>
                <strong>{t('demo.badge')}</strong> · {t('demo.banner')}
              </span>
              <div className="cluster">
                <DemoButton label="demo.restart" variant="secondary" />
                <ButtonLink to={PATHS.createAccount} variant="ghost">
                  {t('auth.createLink')}
                </ButtonLink>
              </div>
            </div>
          </Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <section className="stack">
          <span className="eyebrow">{t('dashboard.eyebrow')}</span>
          <h1 className="title-xl">
            {session.status === 'account' && session.displayName
              ? t('dashboard.welcomeName', { name: session.displayName })
              : t('dashboard.welcome')}
          </h1>
          <p className="lede">{t('dashboard.lede')}</p>
        </section>
      </div>
    </AppShell>
  );
}
