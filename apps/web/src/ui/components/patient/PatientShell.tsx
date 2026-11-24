import type { ReactNode } from 'react';
import { usePatient, useSession, useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { ButtonLink } from '../Button';
import { DemoButton } from '../DemoButton';
import { Icon } from '../Icon';
import { LockScreen } from './AppLock';
import { DemoRail } from './DemoRail';
import { ReminderWatcher } from './Reminders';
import { HearthPrompts } from '../hearth/HearthPrompts';

/**
 * The top of every signed-in screen, inside the workspace frame (WorkspaceLayout): whose
 * workspace is open, the demo banner ("synthetic patient", AGENTS.md §2.4), then the page.
 */
export function PatientShell({ children }: { children: ReactNode }) {
  const t = useT();
  const session = useSession();
  const patient = usePatient();
  const isDemo = session.status === 'demo';

  return (
    <div className="stack stack--lg page ws-page">
      {patient.profiles.active !== null && (
        <p className="profile-banner cluster cluster--sm" role="status">
          <Icon name="heart" />
          {t('profiles.active', {
            name: patient.profiles.list.find((p) => p.id === patient.profiles.active)?.label ?? '',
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
      {isDemo && !patient.lock.locked && patient.ready && <DemoRail />}
      {!patient.lock.locked && <HearthPrompts />}
      {!patient.lock.locked && <ReminderWatcher />}
      {patient.lock.locked ? (
        <LockScreen />
      ) : patient.ready ? (
        children
      ) : (
        <p className="muted" role="status">
          {t('app.loading')}
        </p>
      )}
    </div>
  );
}
