// The patient's private state on this device (architecture §8.4). Stored only in the Vault,
// encrypted. Pure helpers: every change returns a new state.
import type { Group, Verdicts } from '../../domain';
import type { FactStore } from '../../records/facts';
import type { Timeline } from '../../records/lines';
import type { PrivacyMode } from './ports';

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

/** A trial whose group changed after a new trial list (Amendment Watch, TRI-06). */
export interface WatchChange {
  readonly nctId: string;
  readonly from: Group | 'NEW';
  readonly to: Group;
  readonly bundleVersion: number;
  readonly at: string;
}

export interface ScreeningRecord {
  readonly at: string;
  readonly trials: number;
  readonly judgedOnDevice: number;
  readonly judgedInCloud: number;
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

/**
 * Amendment Watch (TRI-06): compares this screening's groups with the last one's, after a new
 * trial list. Only moves toward a match are reported ("a door just opened").
 */
export function watchChanges(
  previous: Readonly<Record<string, Group>> | undefined,
  next: Readonly<Record<string, Group>>,
  bundleVersion: number,
  at: string,
): WatchChange[] {
  if (!previous) return [];
  const rank: Record<Group, number> = { NOT_A_MATCH: 0, NEEDS_CONVERSATION: 1, POSSIBLE_MATCH: 2 };
  const out: WatchChange[] = [];
  for (const [nctId, to] of Object.entries(next)) {
    const from = previous[nctId];
    if (to === 'NOT_A_MATCH') continue;
    if (from === undefined) out.push({ nctId, from: 'NEW', to, bundleVersion, at });
    else if (rank[to] > rank[from]) out.push({ nctId, from, to, bundleVersion, at });
  }
  return out.sort((a, b) => a.nctId.localeCompare(b.nctId));
}

export function toggleSaved(s: PatientState, nctId: string): PatientState {
  return {
    ...s,
    saved: s.saved.includes(nctId) ? s.saved.filter((x) => x !== nctId) : [...s.saved, nctId],
  };
}
