import { useNavigate } from 'react-router-dom';
import { useAuthActions, useSession, useT, type MessageKey } from '../../application';
import {
  Alert,
  AppShell,
  Button,
  ButtonLink,
  DemoButton,
  HowItWorks,
  Icon,
  ThresholdScene,
  TrialListStatus,
} from '../components';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { PATHS } from '../routing/paths';

const PRIVACY: readonly MessageKey[] = [
  'dashboard.privacyRecords',
  'dashboard.privacyChecks',
  'dashboard.privacyShare',
];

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
          {!busy && <Icon name="sign-out" />}
          {isDemo ? t('demo.end') : t('auth.signOut')}
        </Button>
      }
    >
      <div className="stack stack--lg page">
        {isDemo && (
          <div className="demo-banner" role="status">
            <p className="demo-banner__text">
              <span className="badge">{t('demo.badge')}</span>
              <span>{t('demo.banner')}</span>
            </p>
            <div className="cluster cluster--sm">
              <DemoButton label="demo.restart" variant="secondary" />
              <ButtonLink to={PATHS.createAccount} variant="ghost">
                {t('auth.createLink')}
              </ButtonLink>
            </div>
          </div>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <header className="stack stack--sm">
          <span className="eyebrow">{t('dashboard.eyebrow')}</span>
          <h1 className="title-xl">
            {session.status === 'account' && session.displayName
              ? t('dashboard.welcomeName', { name: session.displayName })
              : t('dashboard.welcome')}
          </h1>
          <p className="lede">{t('dashboard.lede')}</p>
        </header>
        <TrialListStatus />
        <div className="dash-grid">
          <section className="card dash-empty" aria-labelledby="empty-title">
            <ThresholdScene size="sm" />
            <div className="stack stack--sm">
              <h2 id="empty-title" className="title-lg">
                {t('dashboard.emptyTitle')}
              </h2>
              <p className="muted">{t('dashboard.emptyBody')}</p>
            </div>
          </section>
          <section className="band stack" aria-labelledby="private-title">
            <span className="icon-tile icon-tile--dawn">
              <Icon name="lock" className="icon--lg" />
            </span>
            <h2 id="private-title" className="title-lg">
              {t('dashboard.privacyTitle')}
            </h2>
            <ul className="checklist">
              {PRIVACY.map((key) => (
                <li key={key}>
                  <Icon name="check" />
                  <span>{t(key)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <section className="stack stack--md" aria-labelledby="next-title">
          <h2 id="next-title" className="title-lg">
            {t('dashboard.stepsTitle')}
          </h2>
          <HowItWorks />
        </section>
      </div>
    </AppShell>
  );
}
