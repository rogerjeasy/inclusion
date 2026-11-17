import { Link, useLocation } from 'react-router-dom';
import { useT } from '../../../application';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';
import { WORKSPACE_NAV, activeNavItem } from './workspaceNav';

/**
 * The workspace sections, grouped. In the collapsed rail only icons show; each label stays in the
 * accessibility tree and shows as a tooltip on hover.
 */
export function SidebarNav({
  onNavigate,
  rail = false,
}: {
  onNavigate?: () => void;
  rail?: boolean;
}) {
  const t = useT();
  const { pathname } = useLocation();
  const active = activeNavItem(pathname);
  return (
    <nav aria-label={t('appNav.label')} className="side-nav">
      {WORKSPACE_NAV.map((group) => (
        <div key={group.label} className="side-nav__group">
          <p className="side-nav__heading">{t(group.label)}</p>
          <ul className="side-nav__list">
            {group.items.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={onNavigate}
                  title={rail ? t(item.label) : undefined}
                  className={cn('side-nav__link', active === item && 'side-nav__link--active')}
                  aria-current={active === item ? 'page' : undefined}
                >
                  <Icon name={item.icon} />
                  <span className="side-nav__label">{t(item.label)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
