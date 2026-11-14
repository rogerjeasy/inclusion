import { Link, type LinkProps } from 'react-router-dom';
import { PATHS, type SectionId } from '../../routing/paths';

/**
 * A link to a home-page section; works from any page (the home page scrolls to it). Other props
 * pass through, so wrappers such as the mobile menu's SheetClose can add their click handler.
 */
export function SectionLink({ section, ...props }: { section: SectionId } & Omit<LinkProps, 'to'>) {
  return <Link {...props} to={{ pathname: PATHS.home, hash: section }} />;
}
