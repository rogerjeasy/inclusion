// Amendment Watch (TRI-06): how each trial's program differs from the version last published for
// it. Deterministic, no AI. buildBundle keeps one snapshot per trial (`publishedPrograms/{nctId}`,
// Functions only) of the program it last shipped and in which bundle version; the diff it computed
// stays on the program until the trial changes again, so a device that skipped a bundle still sees
// it.
import { diffRules, type CriteriaProgram1, type Site } from '@inclusion/trials';

export const PUBLISHED_PROGRAMS = 'publishedPrograms';

export type ProgramDiff = NonNullable<CriteriaProgram1['diff']>;

/** What the server keeps about the last shipped program of one trial (public trial data only). */
export interface Snapshot {
  readonly sourceHash: string;
  readonly hard: CriteriaProgram1['hard'];
  readonly soft: CriteriaProgram1['soft'];
  readonly sites: readonly Site[];
  /** The last bundle version that shipped this program. */
  readonly shippedIn: number;
  /** The diff shipped with this program, if it was an amendment. */
  readonly diff?: ProgramDiff;
}

const siteKey = (s: Site) => [s.facility, s.city, s.state ?? '', s.zip ?? ''].join('|');

/** Recruiting sites in `after` that were absent, or not recruiting, in `before`. */
export function sitesAdded(before: readonly Site[], after: readonly Site[]): number {
  const recruiting = new Set(before.filter((s) => s.status === 'RECRUITING').map(siteKey));
  return new Set(
    after.filter((s) => s.status === 'RECRUITING' && !recruiting.has(siteKey(s))).map(siteKey),
  ).size;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface Amendment {
  /** The diff to ship with the program now, or undefined for none. */
  readonly diff?: ProgramDiff;
  /** True when this build found a new change (rules or recruiting sites). */
  readonly amended: boolean;
}

/** Compares the program about to ship with the last shipped one. */
export function amendment(previous: Snapshot | undefined, program: CriteriaProgram1): Amendment {
  if (previous === undefined) return { amended: false };
  const rules = diffRules(previous, program);
  const sitesChanged = sitesAdded(previous.sites, program.sites);
  if (rules.changes.length === 0 && sitesChanged === 0) {
    // Nothing new: the last amendment (if any) keeps showing until the next one.
    return previous.diff === undefined
      ? { amended: false }
      : { diff: previous.diff, amended: false };
  }
  const diff: ProgramDiff = {
    fromVersion: previous.shippedIn,
    changed: [...rules.changed],
    changes: [...rules.changes],
    sitesChanged,
    ...(program.lastUpdated !== undefined && DATE.test(program.lastUpdated)
      ? { changedOn: program.lastUpdated }
      : {}),
  };
  return { diff, amended: true };
}

/** The snapshot of a program exactly as it shipped in bundle `version` (its diff included). */
export function snapshotOf(program: CriteriaProgram1, version: number): Snapshot {
  return {
    sourceHash: program.sourceHash,
    hard: program.hard,
    soft: program.soft,
    sites: program.sites,
    shippedIn: version,
    ...(program.diff === undefined ? {} : { diff: program.diff }),
  };
}

/** Reads a stored snapshot defensively (anything malformed counts as "never shipped"). */
export function readSnapshot(d: Record<string, unknown> | undefined): Snapshot | undefined {
  if (d === undefined) return undefined;
  const { sourceHash, hard, soft, sites, shippedIn, diff } = d;
  if (
    typeof sourceHash !== 'string' ||
    !Array.isArray(hard) ||
    !Array.isArray(soft) ||
    !Array.isArray(sites) ||
    typeof shippedIn !== 'number'
  ) {
    return undefined;
  }
  return {
    sourceHash,
    hard: hard as Snapshot['hard'],
    soft: soft as Snapshot['soft'],
    sites: sites as Site[],
    shippedIn,
    ...(typeof diff === 'object' && diff !== null ? { diff: diff as ProgramDiff } : {}),
  };
}
