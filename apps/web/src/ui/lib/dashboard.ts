// Decisions behind the dashboard widgets. Pure, so they are unit-tested (AGENTS.md §4.5).
import type { Group, MessageKey } from '../../application';
import { PATHS } from '../routing/paths';

/** Morning, afternoon or evening for a local hour (0–23). */
export function greetingKey(hour: number): MessageKey {
  if (hour >= 5 && hour < 12) return 'dash.morning';
  if (hour >= 12 && hour < 18) return 'dash.afternoon';
  return 'dash.evening';
}

export type StepStatus = 'done' | 'current' | 'later';

export interface JourneyStep {
  readonly id: 'records' | 'facts' | 'screen' | 'brief';
  readonly label: MessageKey;
  readonly to: string;
  readonly status: StepStatus;
}

export interface JourneyInput {
  readonly sources: number;
  readonly facts: number;
  readonly toReview: number;
  readonly conflicts: number;
  readonly screened: boolean;
  readonly shared: boolean;
}

/**
 * The four steps from records to a conversation. A step is done on its own evidence; the first
 * step not done is the current one, and the ones after it come later.
 */
export function journeySteps(i: JourneyInput): readonly JourneyStep[] {
  const done = {
    records: i.sources > 0 || i.facts > 0,
    facts: i.facts > 0 && i.toReview === 0 && i.conflicts === 0,
    screen: i.screened,
    brief: i.shared,
  };
  const base = [
    { id: 'records', label: 'dash.stepRecords', to: PATHS.records },
    { id: 'facts', label: 'dash.stepFacts', to: PATHS.facts },
    { id: 'screen', label: 'dash.stepScreen', to: PATHS.results },
    { id: 'brief', label: 'dash.stepBrief', to: PATHS.careBrief },
  ] as const;
  let currentFound = false;
  return base.map((s) => {
    if (done[s.id]) return { ...s, status: 'done' as const };
    if (!currentFound) {
      currentFound = true;
      return { ...s, status: 'current' as const };
    }
    return { ...s, status: 'later' as const };
  });
}

/** Share of steps done, 0–1. */
export const journeyProgress = (steps: readonly JourneyStep[]): number =>
  steps.length === 0 ? 0 : steps.filter((s) => s.status === 'done').length / steps.length;

export interface GroupCount {
  readonly group: Group;
  readonly count: number;
}

const GROUP_ORDER: readonly Group[] = ['POSSIBLE_MATCH', 'NEEDS_CONVERSATION', 'NOT_A_MATCH'];

/** How many trials fall in each group, in a fixed order (every group listed, even at zero). */
export function groupCounts(trials: readonly { readonly group: Group }[]): readonly GroupCount[] {
  return GROUP_ORDER.map((group) => ({
    group,
    count: trials.filter((r) => r.group === group).length,
  }));
}

export interface ArcSegment {
  readonly group: Group;
  /** stroke-dasharray for a circle of this circumference. */
  readonly dash: string;
  /** stroke-dashoffset: where this segment starts. */
  readonly offset: number;
}

/** Donut segments for a circle of circumference `c`. Empty groups get no segment. */
export function donutSegments(counts: readonly GroupCount[], c: number): readonly ArcSegment[] {
  const total = counts.reduce((x, g) => x + g.count, 0);
  if (total === 0) return [];
  let start = 0;
  return counts
    .filter((g) => g.count > 0)
    .map((g) => {
      const len = (g.count / total) * c;
      const seg = {
        group: g.group,
        dash: `${round(len)} ${round(c - len)}`,
        offset: round(-start),
      };
      start += len;
      return seg;
    });
}

const round = (x: number) => Math.round(x * 100) / 100 || 0;
