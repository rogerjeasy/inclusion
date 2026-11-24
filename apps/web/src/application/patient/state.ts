// The patient's private state on this device (architecture §8.4). Stored only in the Vault,
// encrypted. Pure helpers: every change returns a new state.
import type { CriteriaProgram, Group, Verdicts } from '../../domain';
import type { FactStore } from '../../records/facts';
import type { Timeline } from '../../records/lines';
import type { PrivacyMode, VerdictSources } from './ports';
import type { Reminder } from './reminders';
import type { CrossroadsScenario, KeepDoorsOpenBrief } from '../crossroads/types';
import type { VisitLoopState } from './visitLoop';
import type { ResultsVault } from '../results/state';
import type { PulseState } from '../pulse/state';

export interface TravelProfile {
  readonly zip: string;
  readonly radiusKm: number;
  readonly lat: number;
  readonly lon: number;
}

export type SourceKind = 'SAMPLE' | 'FILE' | 'PORTAL' | 'NOTE' | 'PHOTO' | 'CARE_TEAM';

export interface SourceRecord {
  readonly kind: SourceKind;
  /** File name, portal name or the sample patient's synthetic name. Stays on the device. */
  readonly label: string;
  readonly at: string;
  readonly facts: number;
}

export interface SharedBrief {
  readonly id: string;
  readonly key: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  /** When the patient last reviewed the care team's answers. */
  readonly reviewedAt?: string;
}

/**
 * A trial that changed for this person after a new trial list (Amendment Watch, TRI-06): a door
 * that opened, a saved or open trial that changed group, or one that amended its criteria.
 */
export interface WatchChange {
  readonly nctId: string;
  readonly from: Group | 'NEW';
  readonly to: Group;
  readonly bundleVersion: number;
  readonly at: string;
  /** Toward a match, away from one, or the same group (an amendment only). Absent = OPENED. */
  readonly direction?: 'OPENED' | 'CLOSED' | 'SAME';
  /** The trial's own criteria changed in this list (the program carries a diff). */
  readonly amended?: boolean;
  /** When the registry says it changed (the program's diff.changedOn). */
  readonly changedOn?: string;
  /** How many of its sites changed (opened, closed or moved). */
  readonly sitesChanged?: number;
}

export interface WatchContext {
  /** The new trial list's programs, for their amendment diffs. */
  readonly programs?: ReadonlyMap<string, CriteriaProgram>;
  /** Saved trials are watched in every direction. */
  readonly saved?: readonly string[];
}

export interface ScreeningRecord {
  readonly at: string;
  readonly trials: number;
  readonly judgedOnDevice: number;
  readonly judgedInCloud: number;
  /** Hearth: answered on a trusted family device. */
  readonly judgedOnFamily?: number;
  readonly unknown: number;
  readonly bundleVersion: number | null;
}

export interface PatientState {
  readonly v: 1;
  readonly facts: FactStore;
  readonly travel: TravelProfile | null;
  readonly privacy: PrivacyMode;
  /** The patient's explicit confirmation of the cloud backup (PRV-01). */
  readonly cloudConsentAt?: string;
  readonly verdicts: Verdicts;
  /** Where each verdict came from, keyed like `verdicts` (absent for older records). */
  readonly verdictBy?: VerdictSources;
  /** The model that prepared a demo's answers in advance (the demo pack), for their label. */
  readonly preparedBy?: string;
  readonly sources: readonly SourceRecord[];
  readonly timeline?: Timeline;
  readonly saved: readonly string[];
  readonly trialNotes: Readonly<Record<string, string>>;
  readonly shares: readonly SharedBrief[];
  /** Groups at the last screening, for Amendment Watch. */
  readonly lastGroups?: Readonly<Record<string, Group>>;
  readonly lastBundleVersion?: number;
  readonly changes: readonly WatchChange[];
  readonly lastScreening?: ScreeningRecord;
  /** The Airplane Challenge was offered (PRV-04). */
  readonly airplaneOffered?: boolean;
  /** Days without use after which the app wipes itself (PRV-10); null = never. */
  readonly autoWipeDays: number | null;
  readonly lastUsedAt?: string;
  /** Criteria Pressure Map opt-in (ECO-02); off unless the person turns it on. */
  readonly pressureOptIn?: boolean;
  /** When this device last sent a Pressure Map report (at most once a week). */
  readonly pressureSentAt?: string | undefined;
  /** Permanent randomized answers, one per true category (kept so repeat reports leak nothing). */
  readonly pressureMemo?: Readonly<Record<string, string>>;
  /** The synthetic patient this demo started from (the demo pack applies to it). */
  readonly sampleId?: string;
  /** "Share anonymous usage counts" (PRV-13); unset follows `telemetry_enabled_default`. */
  readonly telemetryOptIn?: boolean;
  /** "Count my screenings toward public totals" (ECO-04); off unless turned on. */
  readonly impactOptIn?: boolean;
  /** Eligibility Calendar reminders (MAT-07). */
  readonly reminders?: readonly Reminder[];
  /** Saved Crossroads scenarios (read back through parseScenarios). */
  readonly crossroads?: readonly CrossroadsScenario[];
  /** The Crossroads table chosen for the brief ("Keep-doors-open brief"). */
  readonly crossroadsBrief?: KeepDoorsOpenBrief;
  /** Visit Loop: upcoming visits, After-Visit Summaries and proactive Door Check alerts. */
  readonly visitLoop?: VisitLoopState;
  /** Results Before the Call: the results inbox, its history and calm mode. */
  readonly results?: ResultsVault;
  /** Daily Pulse check-ins, clinic numbers and reminder (application/pulse). */
  readonly pulse?: PulseState;
}

export const EMPTY_PATIENT: PatientState = {
  v: 1,
  facts: {},
  travel: null,
  privacy: 'DEVICE_ONLY',
  verdicts: {},
  sources: [],
  saved: [],
  trialNotes: {},
  shares: [],
  changes: [],
  autoWipeDays: null,
};

export const PATIENT_KEY = 'patient';

/** Narrows what came out of the vault (an older or damaged record becomes a fresh start). */
export function parsePatient(raw: unknown): PatientState {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PATIENT;
  const r = raw as Partial<PatientState>;
  if (r.v !== 1 || typeof r.facts !== 'object' || r.facts === null) return EMPTY_PATIENT;
  return {
    ...EMPTY_PATIENT,
    ...r,
    privacy: r.privacy === 'CLOUD_BACKUP' && r.cloudConsentAt ? 'CLOUD_BACKUP' : 'DEVICE_ONLY',
    sources: Array.isArray(r.sources) ? r.sources : [],
    saved: Array.isArray(r.saved) ? r.saved : [],
    shares: Array.isArray(r.shares) ? r.shares : [],
    changes: Array.isArray(r.changes) ? r.changes : [],
    autoWipeDays: typeof r.autoWipeDays === 'number' ? r.autoWipeDays : null,
  };
}

/** Whether the app should wipe itself now (PRV-10 auto-expire). */
export function shouldAutoWipe(s: PatientState, now: Date): boolean {
  if (s.autoWipeDays === null || !s.lastUsedAt) return false;
  const last = Date.parse(s.lastUsedAt);
  return Number.isFinite(last) && now.getTime() - last > s.autoWipeDays * 86_400_000;
}

/** Whether a program's own rules or sites changed in this trial list. */
export function isAmended(p: CriteriaProgram | undefined): boolean {
  const d = p?.diff;
  if (!d) return false;
  return d.changed.length > 0 || (d.changes?.length ?? 0) > 0 || (d.sitesChanged ?? 0) > 0;
}

/**
 * Amendment Watch (TRI-06): compares this screening's groups with the last one's, after a new
 * trial list. Reported: every move toward a match ("a door just opened", including new trials),
 * a saved or open trial that moved away from one, and a saved or open trial that amended its
 * criteria or sites without changing the person's group.
 */
export function watchChanges(
  previous: Readonly<Record<string, Group>> | undefined,
  next: Readonly<Record<string, Group>>,
  bundleVersion: number,
  at: string,
  ctx: WatchContext = {},
): WatchChange[] {
  if (!previous) return [];
  const rank: Record<Group, number> = { NOT_A_MATCH: 0, NEEDS_CONVERSATION: 1, POSSIBLE_MATCH: 2 };
  const saved = new Set(ctx.saved ?? []);
  const out: WatchChange[] = [];
  for (const [nctId, to] of Object.entries(next)) {
    const from = previous[nctId];
    const p = ctx.programs?.get(nctId);
    const amended = isAmended(p);
    const sites = p?.diff?.sitesChanged ?? 0;
    const watched = saved.has(nctId) || (from !== undefined && from !== 'NOT_A_MATCH');
    let direction: WatchChange['direction'];
    if (from === undefined) direction = to === 'NOT_A_MATCH' ? undefined : 'OPENED';
    else if (rank[to] > rank[from]) direction = 'OPENED';
    else if (rank[to] < rank[from]) direction = watched ? 'CLOSED' : undefined;
    else direction = amended && (watched || to !== 'NOT_A_MATCH') ? 'SAME' : undefined;
    if (!direction) continue;
    out.push({
      nctId,
      from: from ?? 'NEW',
      to,
      bundleVersion,
      at,
      direction,
      ...(amended && { amended: true }),
      ...(amended && p?.diff?.changedOn !== undefined && { changedOn: p.diff.changedOn }),
      ...(amended && sites > 0 && { sitesChanged: sites }),
    });
  }
  const order = { OPENED: 0, CLOSED: 1, SAME: 2 } as const;
  return out.sort(
    (a, b) =>
      order[a.direction ?? 'OPENED'] - order[b.direction ?? 'OPENED'] ||
      a.nctId.localeCompare(b.nctId),
  );
}

export function toggleSaved(s: PatientState, nctId: string): PatientState {
  return {
    ...s,
    saved: s.saved.includes(nctId) ? s.saved.filter((x) => x !== nctId) : [...s.saved, nctId],
  };
}
