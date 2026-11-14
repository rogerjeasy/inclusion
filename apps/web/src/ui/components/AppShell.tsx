import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PATHS } from '../routing/paths';

/** Page frame shared by every screen: header with the brand, optional actions, main content. */
export function AppShell({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="app-header">
        <div className="container app-header__inner">
          <Link to={PATHS.home} className="brand">
            <img src="/icon.svg" alt="" width={32} height={32} />
            Inclusion
          </Link>
          {actions && <div className="cluster">{actions}</div>}
        </div>
      </header>
      <main className="app-main container">{children}</main>
    </>
  );
}
