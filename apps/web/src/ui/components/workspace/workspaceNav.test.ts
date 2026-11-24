import { PATHS } from '../../routing/paths';
import { WORKSPACE_NAV, activeNavItem } from './workspaceNav';

describe('activeNavItem', () => {
  it('finds the item for its own route', () => {
    expect(activeNavItem(PATHS.facts)?.label).toBe('appNav.facts');
    expect(activeNavItem(PATHS.dashboard)?.label).toBe('appNav.home');
  });
  it('files a trial page under Results', () => {
    expect(activeNavItem('/trials/NCT01234567')?.to).toBe(PATHS.results);
  });
  it('returns null for a route outside the workspace', () => {
    expect(activeNavItem('/nowhere')).toBeNull();
  });
  it('lists every route once', () => {
    const routes = WORKSPACE_NAV.flatMap((g) => g.items.map((i) => i.to));
    expect(new Set(routes).size).toBe(routes.length);
  });
});

describe('WORKSPACE_NAV', () => {
  it('shows the core path first and folds the long tail away', () => {
    const [first] = WORKSPACE_NAV;
    expect(first?.items.map((i) => i.to)).toEqual([
      PATHS.dashboard,
      PATHS.facts,
      PATHS.results,
      PATHS.privacy,
    ]);
    const visible = WORKSPACE_NAV.filter((g) => !g.more).flatMap((g) => g.items);
    expect(visible.length).toBeLessThanOrEqual(12);
    expect(WORKSPACE_NAV.filter((g) => g.more)).toHaveLength(1);
  });
});
