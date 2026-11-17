import { NavLink } from 'react-router-dom';
import { useT } from '../../../application';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';
import { NAV_ITEMS } from './navItems';

/**
 * The public pages, laid out by the caller: a row in the header, a column in the mobile menu.
 * The current page is marked with aria-current (NavLink) and an animated indicator.
 */
export function NavLinks({
  className,
  linkClassName,
  withIcons = false,
  wrap = (node) => node,
}: {
  className?: string;
  linkClassName?: string;
  withIcons?: boolean;
  /** Wraps each link, e.g. so tapping it also closes the mobile menu. */
  wrap?: (link: React.ReactElement) => React.ReactElement;
}) {
  const t = useT();
  return (
    <ul className={cn('flex list-none', className)}>
      {NAV_ITEMS.map((item) => (
        <li key={item.to}>
          {wrap(
            <NavLink to={item.to} className={cn('nav-link', linkClassName)}>
              {withIcons && <Icon name={item.icon} />}
              <span>{t(item.label)}</span>
            </NavLink>,
          )}
        </li>
      ))}
    </ul>
  );
}
