import { FEATURES, type Feature } from '../../../application';
import { PATHS } from '../../routing/paths';
import { WORKSPACE_NAV, activeNavItem, activeTab, visibleNav } from './workspaceNav';

const allOn = Object.fromEntries(FEATURES.map((f) => [f, true])) as Record<Feature, boolean>;
const routes = (id: string) => WORKSPACE_NAV.find((g) => g.id === id)?.items.map((i) => i.to) ?? [];

describe('activeNavItem', () => {
  it('finds the item for its own route', () => {
    expect(activeNavItem(PATHS.facts)?.label).toBe('appNav.facts');
    expect(activeNavItem(PATHS.dashboard)?.label).toBe('appNav.today');
  });
  it('files a trial page under Results and the Symptom Story under Daily Pulse', () => {
    expect(activeNavItem('/trials/NCT01234567')?.to).toBe(PATHS.results);
    expect(activeNavItem(PATHS.pulseStory)?.to).toBe(PATHS.pulse);
  });
  it('returns null for a route outside the workspace', () => {
    expect(activeNavItem('/nowhere')).toBeNull();
  });
  it('lists every route once', () => {
    const all = WORKSPACE_NAV.flatMap((g) => g.items.map((i) => i.to));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('WORKSPACE_NAV', () => {
  it('has four sections: Today, Doors, Records, Circle', () => {
    expect(WORKSPACE_NAV.map((g) => g.id)).toEqual(['today', 'doors', 'records', 'circle']);
  });
  it('lands each section on its first page', () => {
    expect(WORKSPACE_NAV.map((g) => g.items[0].to)).toEqual([
      PATHS.dashboard,
      PATHS.results,
      PATHS.records,
      PATHS.circle,
    ]);
  });
  it('keeps the daily things in Today, nothing folded away', () => {
    expect(routes('today')).toEqual([PATHS.dashboard, PATHS.pulse, PATHS.inbox, PATHS.visits]);
  });
  it('puts the trial tools in Doors, the records in Records, people and privacy in Circle', () => {
    expect(routes('doors')).toEqual([
      PATHS.results,
      PATHS.browse,
      PATHS.compare,
      PATHS.doorCheck,
      PATHS.crossroads,
      PATHS.glossary,
      PATHS.pressure,
    ]);
    expect(routes('records')).toEqual([
      PATHS.records,
      PATHS.facts,
      PATHS.interview,
      PATHS.timeline,
    ]);
    expect(routes('circle')).toEqual([
      PATHS.circle,
      PATHS.careBrief,
      PATHS.profiles,
      PATHS.privacy,
    ]);
  });
});

describe('activeTab', () => {
  it.each([
    [PATHS.dashboard, 'today'],
    [PATHS.pulse, 'today'],
    [PATHS.pulseStory, 'today'],
    [PATHS.inbox, 'today'],
    [PATHS.visits, 'today'],
    [PATHS.results, 'doors'],
    ['/trials/NCT01234567', 'doors'],
    [PATHS.browse, 'doors'],
    [PATHS.compare, 'doors'],
    [PATHS.doorCheck, 'doors'],
    [PATHS.crossroads, 'doors'],
    [PATHS.glossary, 'doors'],
    [PATHS.records, 'records'],
    [PATHS.facts, 'records'],
    [PATHS.interview, 'records'],
    [PATHS.timeline, 'records'],
    [PATHS.circle, 'circle'],
    [PATHS.circleJoin, 'circle'],
    [PATHS.careBrief, 'circle'],
    [PATHS.profiles, 'circle'],
    [PATHS.privacy, 'circle'],
  ])('files %s under %s', (path, tab) => {
    expect(activeTab(path)).toBe(tab);
  });
  it('returns null outside the workspace', () => {
    expect(activeTab('/nowhere')).toBeNull();
    expect(activeTab(PATHS.home)).toBeNull();
  });
});

describe('visibleNav', () => {
  it('shows everything while every feature is on', () => {
    expect(visibleNav(allOn)).toEqual(WORKSPACE_NAV);
  });
  it('hides the Pressure Map when its kill switch is off', () => {
    const doors = visibleNav({ ...allOn, pressure_map: false }).find((g) => g.id === 'doors');
    expect(doors?.items.map((i) => i.to)).not.toContain(PATHS.pressure);
    expect(doors?.items[0].to).toBe(PATHS.results);
  });
});
