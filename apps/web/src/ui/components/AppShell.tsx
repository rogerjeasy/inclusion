import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../application';
import { PATHS } from '../routing/paths';
import { PreferencesControls } from './PreferencesControls';

/** Page frame shared by every screen: header, main content, and a footer with preferences. */
export function AppShell({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  const t = useT();
  return (
    <>
      <header className="app-header">
        <div className="container app-header__inner">
          <Link to={PATHS.home} className="brand">
            <img src="/icon.svg" alt="" width={32} height={32} />
            {t('app.name')}
          </Link>
          {actions && <div className="cluster">{actions}</div>}
        </div>
      </header>
      <main className="app-main container">{children}</main>
      <footer className="app-footer">
        <div className="container">
          <PreferencesControls />
        </div>
      </footer>
    </>
  );
}
