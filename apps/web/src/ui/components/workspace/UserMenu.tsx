import { Link } from 'react-router-dom';
import { useSession, useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Icon } from '../Icon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { useEndSession } from './useEndSession';

/** The account menu: who is signed in, shortcuts, and the way out. */
export function UserMenu() {
  const t = useT();
  const session = useSession();
  const { end, isDemo } = useEndSession();
  const name =
    session.status === 'account'
      ? (session.displayName ?? session.email ?? t('shell.accountUser'))
      : t('shell.demoUser');
  const note = session.status === 'account' ? t('shell.accountUser') : t('shell.demoUserNote');
  const initial = session.status === 'account' ? name.trim().charAt(0).toUpperCase() : '';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="user-chip" aria-label={t('shell.account')}>
          <span className="user-chip__avatar" aria-hidden="true">
            {initial || <Icon name="user" />}
          </span>
          <span className="user-chip__text">
            <span className="user-chip__name">{name}</span>
            <span className="user-chip__note">{note}</span>
          </span>
          <Icon name="chevron-down" className="user-chip__chevron" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="user-menu">
        <DropdownMenuLabel className="user-menu__label">
          <span className="user-menu__name">{name}</span>
          <span className="user-menu__note">{note}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={PATHS.privacy}>
            <Icon name="shield" />
            {t('appNav.privacy')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={PATHS.profiles}>
            <Icon name="people" />
            {t('shell.people')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={PATHS.howItWorks}>
            <Icon name="globe" />
            {t('shell.publicSite')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void end()}>
          <Icon name="sign-out" />
          {isDemo ? t('demo.end') : t('auth.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
