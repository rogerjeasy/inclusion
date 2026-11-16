import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthActions, usePatient, useSession, useT } from '../../../application';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PATHS } from '../../routing/paths';
import { Alert } from '../Alert';
import { AppShell } from '../AppShell';
import { Button, ButtonLink } from '../Button';
import { DemoButton } from '../DemoButton';
import { Icon } from '../Icon';
import { AppNav } from './AppNav';
import { CapabilityBadge } from './CapabilityBadge';
import { ProfileSwitcher } from './ProfileSwitcher';

/** Frame for every signed-in screen: capability badge, sign out, section nav and the demo banner. */
export function PatientShell({ children }: { children: ReactNode }) {
  const t = useT();
  const session = useSession();
  const auth = useAuthActions();
  const patient = usePatient();
  const navigate = useNavigate();
  const { run, busy, error } = useAsyncAction();
  const isDemo = session.status === 'demo';

  const signOut = async () => {
    // Ending a demo erases its vault first; the anonymous user is then deleted (AGENTS.md §2.3).
    if (isDemo) await patient.actions.wipe();
    if (await run(() => auth.signOut())) navigate(PATHS.home, { replace: true });
  };

  return (
    <AppShell
      actions={
        <div className="cluster cluster--sm">
          <CapabilityBadge />
          <Button variant="ghost" busy={busy} onClick={signOut}>
            {!busy && <Icon name="sign-out" />}
            <span className="hidden sm:inline">{isDemo ? t('demo.end') : t('auth.signOut')}</span>
          </Button>
        </div>
      }
    >
      <div className="stack stack--lg page">
        <AppNav />
        <ProfileSwitcher />
        {patient.profiles.active !== null && (
          <p className="profile-banner cluster cluster--sm" role="status">
            <Icon name="heart" />
            {t('profiles.active', {
              name:
                patient.profiles.list.find((p) => p.id === patient.profiles.active)?.label ?? '',
            })}
          </p>
        )}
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
        {patient.ready ? (
          children
        ) : (
          <p className="muted" role="status">
            {t('app.loading')}
          </p>
        )}
      </div>
    </AppShell>
  );
}
