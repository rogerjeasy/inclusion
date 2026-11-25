import { Link, useLocation } from 'react-router-dom';
import { useSettings, useT } from '../../../application';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';
import { DoorNewsBadge, useDoorNews } from './DoorNews';
import { activeNavItem, visibleNav } from './workspaceNav';

/**
 * The workspace sections under the four tab headings (Today, Doors, Records, Circle). In the
 * collapsed rail only icons show; each label stays in the accessibility tree and shows as a tooltip
 * on hover.
 */
export function SidebarNav({
  onNavigate,
  rail = false,
}: {
  onNavigate?: () => void;
  rail?: boolean;
}) {
  const t = useT();
  const { features } = useSettings();
  const { pathname } = useLocation();
  const active = activeNavItem(pathname);
  const news = useDoorNews().length;
  return (
    <nav aria-label={t('appNav.label')} className="side-nav">
      {visibleNav(features).map((group) => (
        <div key={group.id} className="side-nav__group">
          <p className="side-nav__heading">{t(group.label)}</p>
          <ul className="side-nav__list">
            {group.items.map((item) => {
              const current = active?.to === item.to;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={onNavigate}
                    title={rail ? t(item.label) : undefined}
                    className={cn('side-nav__link', current && 'side-nav__link--active')}
                    aria-current={current ? 'page' : undefined}
                  >
                    <Icon name={item.icon} />
                    <span className="side-nav__label">{t(item.label)}</span>
                    {/* Door news sits on the Doors section's landing page, also in the rail. */}
                    {group.id === 'doors' && item.to === group.items[0].to && (
                      <DoorNewsBadge count={news} />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
