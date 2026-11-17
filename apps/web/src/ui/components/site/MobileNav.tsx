import { NavLink } from 'react-router-dom';
import { useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Brand } from '../Brand';
import { Icon } from '../Icon';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '../ui/sheet';
import { HeaderActions } from './HeaderActions';
import { NavLinks } from './NavLinks';

/** The header's menu on phones and tablets: a sheet that slides in from the right. */
export function MobileNav() {
  const t = useT();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" className="btn btn--ghost md:hidden" aria-label={t('nav.openMenu')}>
          <Icon name="menu" />
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        closeLabel={t('nav.closeMenu')}
        className="mobile-nav w-[min(22rem,88vw)] gap-6 p-6 pt-[max(1.5rem,env(safe-area-inset-top))]"
      >
        <SheetTitle asChild>
          <div>
            <Brand asLink={false} />
          </div>
        </SheetTitle>
        <SheetDescription className="sr-only">{t('nav.menuTitle')}</SheetDescription>
        <nav aria-label={t('nav.label')} className="mobile-nav__body">
          <ul className="flex list-none flex-col gap-1">
            <li>
              <SheetClose asChild>
                <NavLink to={PATHS.home} end className="nav-link nav-link--block">
                  <Icon name="home" />
                  <span>{t('site.home')}</span>
                </NavLink>
              </SheetClose>
            </li>
          </ul>
          <NavLinks
            className="flex-col gap-1"
            linkClassName="nav-link--block"
            withIcons
            wrap={(link) => <SheetClose asChild>{link}</SheetClose>}
          />
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <HeaderActions block />
        </div>
      </SheetContent>
    </Sheet>
  );
}
