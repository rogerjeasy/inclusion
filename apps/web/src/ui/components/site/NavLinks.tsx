import { useT } from '../../../application';
import { cn } from '../../lib/utils';
import { NAV_ITEMS } from './navItems';
import { SectionLink } from './SectionLink';

/** The section links, laid out by the caller: a row in the header, a column in the mobile menu. */
export function NavLinks({
  className,
  linkClassName,
  wrap = (node) => node,
}: {
  className?: string;
  linkClassName?: string;
  /** Wraps each link, e.g. so tapping it also closes the mobile menu. */
  wrap?: (link: React.ReactElement) => React.ReactElement;
}) {
  const t = useT();
  return (
    <ul className={cn('flex list-none', className)}>
      {NAV_ITEMS.map((item) => (
        <li key={item.section}>
          {wrap(
            <SectionLink section={item.section} className={cn('nav-link', linkClassName)}>
              {t(item.label)}
            </SectionLink>,
          )}
        </li>
      ))}
    </ul>
  );
}
