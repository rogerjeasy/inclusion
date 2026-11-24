import { Link, useLocation } from 'react-router-dom';
import { useT } from '../../../application';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';
import { WORKSPACE_NAV, activeNavItem, type WorkspaceNavGroup } from './workspaceNav';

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
  const list = (items: WorkspaceNavGroup['items']) => (
    <ul className="side-nav__list">
      {items.map((item) => (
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
  );
  return (
    <nav aria-label={t('appNav.label')} className="side-nav">
      {WORKSPACE_NAV.map((group) =>
        group.more && !rail ? (
          <details
            key={group.label}
            className="side-nav__group side-nav__more"
            open={group.items.some((i) => i === active) || undefined}
          >
            <summary className="side-nav__heading side-nav__summary">
              {t(group.label)}
              <Icon name="chevron-down" className="side-nav__chevron" />
            </summary>
            {list(group.items)}
          </details>
        ) : (
          <div key={group.label} className="side-nav__group">
            <p className="side-nav__heading">{t(group.label)}</p>
            {list(group.items)}
          </div>
        ),
      )}
    </nav>
  );
}
