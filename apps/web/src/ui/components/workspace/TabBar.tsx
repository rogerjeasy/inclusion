import { Link, useLocation } from 'react-router-dom';
import { useT } from '../../../application';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';
import { DoorNewsBadge, useDoorNews } from './DoorNews';
import { WORKSPACE_NAV, activeTab } from './workspaceNav';

/**
 * The four top-level tabs (Today, Doors, Records, Circle) along the bottom of phones and tablets;
 * wide screens show the same sections as sidebar headings. Each tab opens its section's landing
 * page. The active tab is marked by a bar, a filled tile and bolder text, never by colour alone.
 * When added results moved trial doors, the Doors tab pulses and shows how many trials changed.
 */
export function TabBar() {
  const t = useT();
  const { pathname } = useLocation();
  const tab = activeTab(pathname);
  const news = useDoorNews().length;
  return (
    <nav aria-label={t('appNav.tabsLabel')} className="tabbar no-print">
      <ul className="tabbar__list">
        {WORKSPACE_NAV.map((group) => {
          const landing = group.items[0].to;
          const active = group.id === tab;
          const pulse = group.id === 'doors' && news > 0;
          return (
            <li key={group.id} className="tabbar__item">
              <Link
                to={landing}
                className={cn(
                  'tabbar__link',
                  active && 'tabbar__link--active',
                  pulse && 'tabbar__link--news',
                )}
                // The landing page itself is "page"; any other page of the section is "true".
                aria-current={active ? (pathname === landing ? 'page' : 'true') : undefined}
              >
                <span className="tabbar__icon">
                  <Icon name={group.icon} />
                </span>
                <span className="tabbar__label">{t(group.label)}</span>
                {pulse && <DoorNewsBadge count={news} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
