// Results Before the Call: what the inbox keeps in the encrypted vault (inside the patient state, so
// it follows the workspace: one per account, caregiver profile or demo, wiped with it). Pure helpers.
import type { LabValue, NarrativeReport, ResultDoorChanges } from '../../domain';
import type { Candidate } from '../../records/facts';
import type { NarrativeReading } from '../../records/results';

/** Calm mode (opt-in): hold new results until the care team has called, or show them explained. */
export type CalmMode = 'AFTER_CALL' | 'EXPLAIN';

export type DeliverySource = 'PORTAL' | 'DEMO' | 'FILE' | 'PHOTO' | 'HEALTH';

/** NEW: not opened yet. HELD: kept back by calm mode. SEEN: opened. ADDED: values added to facts. */
export type DeliveryStatus = 'NEW' | 'HELD' | 'SEEN' | 'ADDED';

export interface ReadReport extends NarrativeReport {
  readonly reading: NarrativeReading;
}

export interface Delivery {
  readonly id: string;
  /** When it arrived on this device (ISO timestamp). */
  readonly at: string;
  readonly source: DeliverySource;
  /** Portal, file or photo name. Stays on the device. */
  readonly label: string;
  /** Only what is new to the vault. */
  readonly labs: readonly LabValue[];
  readonly reports: readonly ReadReport[];
  /** Older values added to the history only. */
  readonly backfill: number;
  /** Fact candidates from the new values (LOINC mapping), added only when the patient says so. */
  readonly candidates: readonly Candidate[];
  readonly status: DeliveryStatus;
  /** What the new values did to the trial doors, once added. */
  readonly doors?: ResultDoorChanges;
  readonly addedAt?: string;
  /** Values or sentences dropped from a photo (not checkable). */
  readonly dropped?: number;
}

export interface ResultsVault {
  readonly v: 1;
  readonly calm?: CalmMode;
  /** Every lab value seen, for trends (and what "new" is measured against). */
  readonly labs: readonly LabValue[];
  /** Every report seen (no text: only what identifies it). */
  readonly reports: readonly Pick<NarrativeReport, 'kind' | 'code' | 'title' | 'date'>[];
  /** Newest first. */
  readonly deliveries: readonly Delivery[];
  /** Demo: how many synthetic deliveries already arrived. */
  readonly demoCursor?: number;
  /** The portal's token state (SMART on FHIR), sealed in the vault with everything else. */
  readonly portal?: unknown;
  /** Calm mode: when to remind the patient that results are waiting. */
  readonly remindAt?: string;
  readonly remindedAt?: string;
  /** When the patient last opened the Doors section (its tab shows door news added after this). */
  readonly doorsSeenAt?: string;
}

export const MAX_DELIVERIES = 20;
export const MAX_HISTORY = 600;
/** Calm mode's reminder, after this many days of holding. */
export const HOLD_REMINDER_DAYS = 2;

export const EMPTY_RESULTS: ResultsVault = { v: 1, labs: [], reports: [], deliveries: [] };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** Narrows what came out of the vault; anything damaged becomes an empty inbox. */
export function parseResults(raw: unknown): ResultsVault | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  return {
    ...(raw as unknown as ResultsVault),
    labs: arr<LabValue>(raw.labs).filter(
      (l) => isObj(l) && typeof l.code === 'string' && typeof l.value === 'number',
    ),
    reports: arr(raw.reports),
    deliveries: arr<Delivery>(raw.deliveries).filter(
      (d) => isObj(d) && typeof d.id === 'string' && Array.isArray(d.labs),
    ),
    ...(raw.calm === 'AFTER_CALL' || raw.calm === 'EXPLAIN' ? { calm: raw.calm } : {}),
  };
}

/** Results waiting for the patient: new or held. */
export const unread = (r: ResultsVault): readonly Delivery[] =>
  r.deliveries.filter((d) => d.status === 'NEW' || d.status === 'HELD');

/** Whether calm mode's reminder is due now. */
export function resultsReminderDue(r: ResultsVault, now: Date): boolean {
  if (!r.remindAt || r.remindedAt) return false;
  const at = Date.parse(r.remindAt);
  return (
    Number.isFinite(at) && now.getTime() >= at && r.deliveries.some((d) => d.status === 'HELD')
  );
}

/** The care team has called: held results are shown, the reminder is cleared. */
export function release(r: ResultsVault): ResultsVault {
  const rest: ResultsVault = { ...r };
  delete (rest as { remindAt?: string }).remindAt;
  delete (rest as { remindedAt?: string }).remindedAt;
  return {
    ...rest,
    deliveries: r.deliveries.map((d) => (d.status === 'HELD' ? { ...d, status: 'NEW' } : d)),
  };
}

export function setCalm(r: ResultsVault, calm: CalmMode): ResultsVault {
  // Switching to "show with explanations" releases anything held.
  return calm === 'EXPLAIN' ? { ...release(r), calm } : { ...r, calm };
}

export function markSeen(r: ResultsVault, id: string): ResultsVault {
  return {
    ...r,
    deliveries: r.deliveries.map((d) =>
      d.id === id && d.status === 'NEW' ? { ...d, status: 'SEEN' } : d,
    ),
  };
}

const instant = (iso: string | undefined): number => {
  const t = iso === undefined ? NaN : Date.parse(iso);
  return Number.isFinite(t) ? t : -Infinity;
};

/**
 * Door news for the Doors tab: the trials whose doors moved (opened, closed, shifted, or a rule that
 * now passes or no longer passes) with results added since the Doors section was last opened.
 * Sorted, without repeats. Timestamps are compared as instants (platforms write them differently).
 */
export function doorNews(r: ResultsVault): readonly string[] {
  const seen = instant(r.doorsSeenAt);
  const ids = new Set<string>();
  for (const d of r.deliveries) {
    if (d.status !== 'ADDED' || !d.doors || instant(d.addedAt) <= seen) continue;
    for (const x of [...d.doors.opened, ...d.doors.closed, ...d.doors.shifted]) ids.add(x.nctId);
    for (const g of d.doors.rules) for (const id of [...g.nowPass, ...g.nowFail]) ids.add(id);
  }
  return [...ids].sort();
}

/**
 * The patient opened the Doors section: its door news is read. The mark is never earlier than the
 * newest addition, so a clock behind the device that added the values still clears it.
 */
export function markDoorsSeen(r: ResultsVault, at: string): ResultsVault {
  let seen = at;
  for (const d of r.deliveries)
    if (d.status === 'ADDED' && d.addedAt !== undefined && instant(d.addedAt) > instant(seen))
      seen = d.addedAt;
  return { ...r, doorsSeenAt: seen };
}

/** The patient left the inbox: every delivery shown as new is now opened. */
export const markAllSeen = (r: ResultsVault): ResultsVault =>
  r.deliveries.some((d) => d.status === 'NEW')
    ? {
        ...r,
        deliveries: r.deliveries.map((d) => (d.status === 'NEW' ? { ...d, status: 'SEEN' } : d)),
      }
    : r;

export function snooze(r: ResultsVault, now: Date): ResultsVault {
  const rest: ResultsVault = { ...r };
  delete (rest as { remindedAt?: string }).remindedAt;
  return {
    ...rest,
    remindAt: new Date(now.getTime() + HOLD_REMINDER_DAYS * 86_400_000).toISOString(),
  };
}
