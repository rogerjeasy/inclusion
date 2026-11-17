import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../../application';
import { Icon } from '../Icon';
import type { SiteLink } from './navItems';

/** A titled column of footer links; each column is its own labelled navigation landmark. */
export function FooterColumn({ title, links }: { title: string; links: readonly SiteLink[] }) {
  const t = useT();
  const id = useId();
  return (
    <nav aria-labelledby={id} className="foot3__col">
      <h2 id={id} className="foot3__heading">
        {title}
      </h2>
      <ul className="foot3__links">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="foot3__link">
              <span>{t(l.label)}</span>
              <Icon name="arrow-right" className="foot3__link-go" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
