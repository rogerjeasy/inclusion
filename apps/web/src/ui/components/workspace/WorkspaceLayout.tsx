import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useT } from '../../../application';
import { useScrollToTop } from '../../hooks/useScrollToTop';
import { cn } from '../../lib/utils';
import { MAIN_ID } from '../AppShell';
import { Icon } from '../Icon';
import { CapabilityBadge } from '../patient/CapabilityBadge';
import { HeaderPreferences } from '../preferences/HeaderPreferences';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '../ui/sheet';
import { useDoorNewsSeen } from './DoorNews';
import { SidebarBody } from './SidebarBody';
import { TabBar } from './TabBar';
import { TopbarSearch } from './TopbarSearch';
import { UserMenu } from './UserMenu';
import { activeNavItem } from './workspaceNav';

/**
 * The signed-in frame, mounted once for every workspace route so it never re-animates between
 * pages: a sidebar (a collapsible rail on wide screens, a drawer on phones and tablets), a frosted
 * topbar with the page title, trial search, preferences and the account menu, then the page. Phones
 * and tablets also get the four section tabs along the bottom.
 */
export function WorkspaceLayout() {
  const t = useT();
  const { pathname } = useLocation();
  const [rail, setRail] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const active = activeNavItem(pathname);
  useScrollToTop();
  useDoorNewsSeen();

  return (
    <div className={cn('ws', rail && 'ws--rail')}>
      <a className="skip-link" href={`#${MAIN_ID}`}>
        {t('app.skip')}
      </a>
      <aside className="ws__side">
        <SidebarBody rail={rail} />
      </aside>
      <div className="ws__main">
        <header className="topbar">
          <Sheet open={drawer} onOpenChange={setDrawer}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="topbar-icon ws__menu"
                aria-label={t('shell.openNav')}
              >
                <Icon name="menu" />
              </button>
            </SheetTrigger>
            <SheetContent
              side="left"
              closeLabel={t('shell.closeNav')}
              className="ws-drawer w-[min(20rem,88vw)] p-0"
            >
              <SheetTitle className="sr-only">{t('shell.workspace')}</SheetTitle>
              <SheetDescription className="sr-only">{t('appNav.label')}</SheetDescription>
              <SidebarBody onNavigate={() => setDrawer(false)} />
            </SheetContent>
          </Sheet>
          <button
            type="button"
            className="topbar-icon ws__collapse"
            onClick={() => setRail((r) => !r)}
            aria-label={rail ? t('shell.expand') : t('shell.collapse')}
            aria-pressed={rail}
          >
            <Icon name={rail ? 'panel-open' : 'panel-close'} />
          </button>
          <div className="topbar__title">
            <span className="topbar__crumb">{t('shell.workspace')}</span>
            {active && (
              <span className="topbar__page">
                <Icon name="chevron-right" />
                {t(active.label)}
              </span>
            )}
          </div>
          <div className="topbar__tools">
            <TopbarSearch />
            <span className="topbar__capability">
              <CapabilityBadge />
            </span>
            <HeaderPreferences />
            <UserMenu />
          </div>
        </header>
        <main id={MAIN_ID} tabIndex={-1} className="ws__content">
          <Outlet />
        </main>
        <footer className="ws__footer">
          <p>{t('shell.footer')}</p>
        </footer>
        <TabBar />
      </div>
    </div>
  );
}
