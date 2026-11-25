import type { Feature, MessageKey } from '../../../application';
import { PATHS } from '../../routing/paths';
import type { IconName } from '../Icon';

export interface WorkspaceNavItem {
  readonly to: string;
  readonly label: MessageKey;
  readonly icon: IconName;
  /** Other routes that belong to this item (e.g. a trial's page belongs to Results). */
  readonly also?: readonly string[];
  /** Shown only while this feature's kill switch is on. */
  readonly feature?: Feature;
}

/** The four top-level sections: the bottom tabs on phones, the sidebar headings on wide screens. */
export type WorkspaceTabId = 'today' | 'doors' | 'records' | 'circle';

export interface WorkspaceNavGroup {
  readonly id: WorkspaceTabId;
  /** The section's name: its sidebar heading and its tab label. */
  readonly label: MessageKey;
  readonly icon: IconName;
  /** The first item is the section's landing page (where its tab goes). */
  readonly items: readonly [WorkspaceNavItem, ...WorkspaceNavItem[]];
}

/**
 * The signed-in sections, as four tabs: Today (the daily companion), Doors (the trials), Records
 * and Circle. One source for the sidebar, the bottom tab bar and the topbar title.
 */
export const WORKSPACE_NAV: readonly WorkspaceNavGroup[] = [
  {
    id: 'today',
    label: 'appNav.today',
    icon: 'sun',
    items: [
      { to: PATHS.dashboard, label: 'appNav.today', icon: 'sun' },
      { to: PATHS.pulse, label: 'pulse.nav', icon: 'activity', also: ['/pulse/'] },
      { to: PATHS.inbox, label: 'inbox.nav', icon: 'trend' },
      { to: PATHS.visits, label: 'visitLoop.nav', icon: 'calendar' },
    ],
  },
  {
    id: 'doors',
    label: 'appNav.doors',
    icon: 'door',
    items: [
      { to: PATHS.results, label: 'appNav.results', icon: 'flask', also: ['/trials/'] },
      { to: PATHS.browse, label: 'browse.nav', icon: 'search' },
      { to: PATHS.compare, label: 'compare.nav', icon: 'bookmark' },
      { to: PATHS.doorCheck, label: 'appNav.doorCheck', icon: 'door' },
      { to: PATHS.crossroads, label: 'crossroads.nav', icon: 'signpost' },
      { to: PATHS.glossary, label: 'glossary.nav', icon: 'book' },
      { to: PATHS.pressure, label: 'pressure.nav', icon: 'globe', feature: 'pressure_map' },
    ],
  },
  {
    id: 'records',
    label: 'appNav.recordsTab',
    icon: 'file',
    items: [
      { to: PATHS.records, label: 'appNav.records', icon: 'file' },
      { to: PATHS.facts, label: 'appNav.facts', icon: 'checklist' },
      { to: PATHS.interview, label: 'shell.interview', icon: 'interview' },
      { to: PATHS.timeline, label: 'shell.timeline', icon: 'route' },
    ],
  },
  {
    id: 'circle',
    label: 'appNav.circle',
    icon: 'heart',
    items: [
      { to: PATHS.circle, label: 'hearth.nav', icon: 'heart', also: [PATHS.circleJoin] },
      { to: PATHS.careBrief, label: 'appNav.brief', icon: 'stethoscope' },
      { to: PATHS.profiles, label: 'shell.people', icon: 'people' },
      { to: PATHS.privacy, label: 'appNav.privacy', icon: 'shield' },
    ],
  },
];

const owns = (item: WorkspaceNavItem, pathname: string) =>
  pathname === item.to || (item.also?.some((prefix) => pathname.startsWith(prefix)) ?? false);

/** The nav item a path belongs to (for the topbar title), or null. */
export function activeNavItem(pathname: string): WorkspaceNavItem | null {
  for (const group of WORKSPACE_NAV) {
    for (const item of group.items) if (owns(item, pathname)) return item;
  }
  return null;
}

/** The top-level tab a path belongs to, or null outside the workspace. */
export function activeTab(pathname: string): WorkspaceTabId | null {
  return WORKSPACE_NAV.find((g) => g.items.some((item) => owns(item, pathname)))?.id ?? null;
}

/** The nav without the items whose feature is turned off; a group's landing page always stays. */
export function visibleNav(
  features: Readonly<Record<Feature, boolean>>,
  nav: readonly WorkspaceNavGroup[] = WORKSPACE_NAV,
): readonly WorkspaceNavGroup[] {
  return nav.map((g) => {
    const [landing, ...rest] = g.items;
    return {
      ...g,
      items: [landing, ...rest.filter((i) => i.feature === undefined || features[i.feature])],
    };
  });
}
