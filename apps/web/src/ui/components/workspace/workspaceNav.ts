import type { MessageKey } from '../../../application';
import { PATHS } from '../../routing/paths';
import type { IconName } from '../Icon';

export interface WorkspaceNavItem {
  readonly to: string;
  readonly label: MessageKey;
  readonly icon: IconName;
  /** Other routes that belong to this item (e.g. a trial's page belongs to Results). */
  readonly also?: readonly string[];
}

export interface WorkspaceNavGroup {
  readonly label: MessageKey;
  readonly items: readonly WorkspaceNavItem[];
  /** Folded away under its heading until opened (or until one of its pages is open). */
  readonly more?: boolean;
}

/**
 * The signed-in sections, grouped as the sidebar shows them. One source for sidebar and topbar.
 * The core path comes first (facts, results, where the AI runs); the long tail is folded under
 * "More tools" so a first visit sees twelve places, not eighteen.
 */
export const WORKSPACE_NAV: readonly WorkspaceNavGroup[] = [
  {
    label: 'shell.groupOverview',
    items: [
      { to: PATHS.dashboard, label: 'appNav.home', icon: 'dashboard' },
      { to: PATHS.facts, label: 'appNav.facts', icon: 'checklist' },
      { to: PATHS.results, label: 'appNav.results', icon: 'flask', also: ['/trials/'] },
      { to: PATHS.privacy, label: 'appNav.privacy', icon: 'shield' },
    ],
  },
  {
    label: 'shell.groupHealth',
    items: [
      { to: PATHS.records, label: 'appNav.records', icon: 'file' },
      { to: PATHS.inbox, label: 'inbox.nav', icon: 'trend' },
    ],
  },
  {
    label: 'shell.groupTrials',
    items: [
      { to: PATHS.browse, label: 'browse.nav', icon: 'search' },
      { to: PATHS.compare, label: 'compare.nav', icon: 'bookmark' },
      { to: PATHS.doorCheck, label: 'appNav.doorCheck', icon: 'door' },
      { to: PATHS.crossroads, label: 'crossroads.nav', icon: 'signpost' },
    ],
  },
  {
    label: 'shell.groupCare',
    items: [
      { to: PATHS.careBrief, label: 'appNav.brief', icon: 'stethoscope' },
      { to: PATHS.circle, label: 'hearth.nav', icon: 'heart', also: [PATHS.circleJoin] },
    ],
  },
  {
    label: 'shell.groupMore',
    more: true,
    items: [
      { to: PATHS.pulse, label: 'pulse.nav', icon: 'activity', also: ['/pulse/'] },
      { to: PATHS.visits, label: 'visitLoop.nav', icon: 'calendar' },
      { to: PATHS.timeline, label: 'shell.timeline', icon: 'route' },
      { to: PATHS.interview, label: 'shell.interview', icon: 'interview' },
      { to: PATHS.profiles, label: 'shell.people', icon: 'people' },
      { to: PATHS.glossary, label: 'glossary.nav', icon: 'book' },
    ],
  },
];

/** The nav item a path belongs to (for the topbar title), or null. */
export function activeNavItem(pathname: string): WorkspaceNavItem | null {
  for (const group of WORKSPACE_NAV) {
    for (const item of group.items) {
      if (pathname === item.to || item.also?.some((prefix) => pathname.startsWith(prefix))) {
        return item;
      }
    }
  }
  return null;
}
