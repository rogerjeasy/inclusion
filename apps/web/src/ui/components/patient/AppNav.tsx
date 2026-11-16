import { NavLink } from 'react-router-dom';
import { useT, type MessageKey } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Icon, type IconName } from '../Icon';

const ITEMS: readonly { to: string; label: MessageKey; icon: IconName }[] = [
  { to: PATHS.dashboard, label: 'appNav.home', icon: 'sparkles' },
  { to: PATHS.facts, label: 'appNav.facts', icon: 'checklist' },
  { to: PATHS.results, label: 'appNav.results', icon: 'flask' },
  { to: PATHS.browse, label: 'browse.nav', icon: 'search' },
  { to: PATHS.compare, label: 'compare.nav', icon: 'bookmark' },
  { to: PATHS.doorCheck, label: 'appNav.doorCheck', icon: 'door' },
  { to: PATHS.careBrief, label: 'appNav.brief', icon: 'stethoscope' },
  { to: PATHS.privacy, label: 'appNav.privacy', icon: 'shield' },
];

/** The signed-in sections. Wraps onto two lines on narrow screens; never scrolls sideways. */
export function AppNav() {
  const t = useT();
  return (
    <nav aria-label={t('appNav.label')} className="app-nav">
      <ul className="app-nav__list">
        {ITEMS.map((i) => (
          <li key={i.to}>
            <NavLink to={i.to} end className="app-nav__link">
              <Icon name={i.icon} />
              <span>{t(i.label)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
