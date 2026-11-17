import { Link } from 'react-router-dom';
import { useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { CapabilityBadge } from '../patient/CapabilityBadge';
import { ProfileSwitcher } from '../patient/ProfileSwitcher';
import { SidebarNav } from './SidebarNav';
import { useEndSession } from './useEndSession';

/** What the sidebar holds, on the desktop rail and in the phone drawer alike. */
export function SidebarBody({
  onNavigate,
  rail = false,
}: {
  onNavigate?: () => void;
  /** The collapsed desktop rail: icons only, labels as tooltips. */
  rail?: boolean;
}) {
  const t = useT();
  const { end, busy, error, isDemo } = useEndSession();
  return (
    <div className="sidebar__body">
      <div className="sidebar__brand">
        <Link to={PATHS.dashboard} className="brand" onClick={onNavigate}>
          <img src="/icon.svg" alt="" width={36} height={36} />
          <span className="sidebar__wordmark">{t('app.name')}</span>
        </Link>
      </div>
      <div className="sidebar__profiles">
        <ProfileSwitcher />
      </div>
      <SidebarNav rail={rail} {...(onNavigate ? { onNavigate } : {})} />
      <div className="sidebar__foot">
        <div className="sidebar__capability">
          <CapabilityBadge />
        </div>
        <p className="sidebar__note">
          <Icon name="lock" />
          <span>{t('shell.privateNote')}</span>
        </p>
        <Button
          variant="ghost"
          busy={busy}
          onClick={end}
          className="sidebar__end"
          title={rail ? (isDemo ? t('demo.end') : t('auth.signOut')) : undefined}
        >
          {!busy && <Icon name="sign-out" />}
          <span className="side-nav__label">{isDemo ? t('demo.end') : t('auth.signOut')}</span>
        </Button>
        {error && <Alert tone="error">{error}</Alert>}
      </div>
    </div>
  );
}
