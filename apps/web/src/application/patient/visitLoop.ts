// Visit Loop: upcoming visits, the pre-visit agenda, what the
// After-Visit Summary said, and the proactive Door Check. Everything here is pure: the state lives
// in the patient's encrypted vault (PatientState.visitLoop), and no model takes part in any
// decision. The model only reads the After-Visit Summary (records/afterVisit.ts, ONLY_ON_DEVICE).
import type {
  CalendarEntry,
  FactImpact,
  Group,
  IsoDate,
  NearMiss,
  ScreeningResults,
} from '../../domain';
import { findDrug, primaryClass } from '../../records/drugs';
import { rankAgenda, type AgendaContribution } from './agendaContribution';
import type { DoorCheckSummary } from './doorCheck';

// ---------- visits ----------

export interface Visit {
  readonly id: string;
  readonly date: IsoDate;
  /** Optional local time, HH:MM. */
  readonly time?: string;
  /** Typed by the patient; stays in the encrypted vault, never shared unless they share it. */
  readonly clinician: string;
  readonly place: string;
  readonly createdAt: string;
  /** When the morning-of reminder was shown (then it isn't repeated). */
  readonly notifiedAt?: string;
}

export interface VisitInput {
  readonly date: string;
  readonly time?: string;
  readonly clinician: string;
  readonly place: string;
}

export type VisitError = 'DATE_INVALID' | 'TIME_INVALID' | 'TOO_LONG';

/** A medicine the After-Visit Summary plans or started, confirmed by the patient. */
export interface PlannedMedication {
  /** RxNorm ingredient name (records/drugs.ts). */
  readonly drug: string;
  readonly therapyClass: string;
  readonly status: 'PLANNED' | 'NEW';
  readonly quote: string;
  /** The planned start (first dose), when the summary gives one. */
  readonly startOn?: IsoDate;
}

export interface AfterVisitRecord {
  readonly id: string;
  readonly at: string;
  readonly visitId?: string;
  readonly method: 'PHOTO' | 'TEXT';
  /** Facts saved from it (after the patient confirmed each). */
  readonly facts: number;
  readonly medications: readonly PlannedMedication[];
  /** Planned procedures, as the summary words them (stays on the device). */
  readonly procedures: readonly { readonly kind: string; readonly quote: string }[];
  readonly nextVisit?: IsoDate;
}

/** A proactive Door Check alert: a planned treatment would close trials the patient matches now. */
export interface DoorAlert {
  readonly therapyClass: string;
  /** The drug as the summary named it (RxNorm ingredient name). */
  readonly drug: string;
  readonly closes: readonly {
    readonly nctId: string;
    readonly title: string;
    readonly distanceKm: number | null;
  }[];
  /** Possible or Needs a conversation before. */
  readonly before: number;
  readonly createdAt: string;
  /** The alert is time-boxed: shown until the first dose (or two weeks, if no date is known). */
  readonly expiresOn: IsoDate;
  readonly dismissedAt?: string;
}

export interface VisitLoopState {
  readonly v: 1;
  readonly visits: readonly Visit[];
  readonly afterVisits: readonly AfterVisitRecord[];
  readonly alerts: readonly DoorAlert[];
}

export const EMPTY_VISIT_LOOP: VisitLoopState = { v: 1, visits: [], afterVisits: [], alerts: [] };
export const MAX_VISITS = 20;
const MAX_TEXT = 120;
/** How long a door alert stays up when the summary gives no start date. */
export const DOOR_ALERT_DAYS = 14;

const isIsoDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** Adds days to an ISO date (UTC civil arithmetic, identical on every platform). */
export function addIsoDays(date: IsoDate, days: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function parseVisitLoop(raw: unknown): VisitLoopState {
  if (typeof raw !== 'object' || raw === null) return EMPTY_VISIT_LOOP;
  const r = raw as Partial<VisitLoopState>;
  if (r.v !== 1) return EMPTY_VISIT_LOOP;
  return {
    v: 1,
    visits: Array.isArray(r.visits) ? r.visits : [],
    afterVisits: Array.isArray(r.afterVisits) ? r.afterVisits : [],
    alerts: Array.isArray(r.alerts) ? r.alerts : [],
  };
}

/** Checks and cleans what the patient typed for a visit. */
export function validateVisit(input: VisitInput): VisitError | VisitInput {
  const date = input.date.trim();
  if (!isIsoDate(date)) return 'DATE_INVALID';
  const time = input.time?.trim() ?? '';
  if (time !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return 'TIME_INVALID';
  const clinician = input.clinician.replace(/\s+/g, ' ').trim();
  const place = input.place.replace(/\s+/g, ' ').trim();
  if (clinician.length > MAX_TEXT || place.length > MAX_TEXT) return 'TOO_LONG';
  return { date, clinician, place, ...(time !== '' && { time }) };
}

const sortVisits = (vs: readonly Visit[]): Visit[] =>
  [...vs].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time ?? '').localeCompare(b.time ?? '') ||
      a.id.localeCompare(b.id),
  );

export function addVisit(
  s: VisitLoopState,
  input: VisitInput,
  id: string,
  at: string,
): VisitLoopState | VisitError {
  const v = validateVisit(input);
  if (typeof v === 'string') return v;
  if (s.visits.length >= MAX_VISITS) return 'TOO_LONG';
  return { ...s, visits: sortVisits([...s.visits, { id, createdAt: at, ...v }]) };
}

export function editVisit(
  s: VisitLoopState,
  id: string,
  input: VisitInput,
): VisitLoopState | VisitError {
  const v = validateVisit(input);
  if (typeof v === 'string') return v;
  return {
    ...s,
    visits: sortVisits(
      s.visits.map((x) => {
        if (x.id !== id) return x;
        const { notifiedAt, id: vid, createdAt } = x;
        // A new date means a new morning reminder.
        return {
          id: vid,
          createdAt,
          ...v,
          ...(notifiedAt !== undefined && x.date === v.date && { notifiedAt }),
        };
      }),
    ),
  };
}

export const deleteVisit = (s: VisitLoopState, id: string): VisitLoopState => ({
  ...s,
  visits: s.visits.filter((v) => v.id !== id),
});

/** Today's and later visits, soonest first. */
export const upcomingVisits = (s: VisitLoopState, today: IsoDate): Visit[] =>
  sortVisits(s.visits.filter((v) => v.date >= today));

export const nextVisit = (s: VisitLoopState, today: IsoDate): Visit | null =>
  upcomingVisits(s, today)[0] ?? null;

/** The hour from which the morning-of reminder may be shown. */
export const MORNING_HOUR = 7;

/** Visits whose morning has come today and that have not been announced yet. */
export function dueVisitReminders(s: VisitLoopState, today: IsoDate, hour: number): Visit[] {
  return hour < MORNING_HOUR ? [] : s.visits.filter((v) => v.date === today && !v.notifiedAt);
}

export const markVisitsNotified = (
  s: VisitLoopState,
  ids: readonly string[],
  at: string,
): VisitLoopState => ({
  ...s,
  visits: s.visits.map((v) => (ids.includes(v.id) && !v.notifiedAt ? { ...v, notifiedAt: at } : v)),
});

// ---------- proactive Door Check ----------

export interface MedicationMention {
  /** The drug as written ("Xeloda 1000 mg/m2"). */
  readonly text: string;
  readonly status: 'PLANNED' | 'NEW' | 'CURRENT' | 'STOPPED';
}

/**
 * Which therapy classes the proactive Door Check must run for (conformance:
 * packages/conformance/visits/proactive-door-check.json): newly planned or started medicines that
 * the bundled RxNorm table maps to a class, once per class, skipping classes already alerted.
 */
export function proactiveDoorChecks(
  meds: readonly MedicationMention[],
  alerted: readonly string[],
): { readonly drug: string; readonly therapyClass: string }[] {
  const out: { drug: string; therapyClass: string }[] = [];
  for (const m of meds) {
    if (m.status !== 'PLANNED' && m.status !== 'NEW') continue;
    const d = findDrug(m.text);
    if (!d) continue;
    const therapyClass = primaryClass(d);
    if (alerted.includes(therapyClass) || out.some((o) => o.therapyClass === therapyClass))
      continue;
    out.push({ drug: d.name, therapyClass });
  }
  return out;
}

/**
 * The time-boxed alert for one Door Check, or null when nothing would close. It runs until the
 * planned start (the first dose) when the summary gives one in the future, else for two weeks.
 */
export function doorAlert(
  summary: DoorCheckSummary,
  drug: string,
  distances: ReadonlyMap<string, number | null>,
  today: IsoDate,
  at: string,
  startOn?: IsoDate,
): DoorAlert | null {
  if (summary.closes.length === 0) return null;
  const expiresOn =
    startOn !== undefined && isIsoDate(startOn) && startOn > today
      ? startOn
      : addIsoDays(today, DOOR_ALERT_DAYS);
  return {
    therapyClass: summary.therapyClass,
    drug,
    closes: summary.closes.map((c) => ({
      nctId: c.nctId,
      title: c.title,
      distanceKm: distances.get(c.nctId) ?? null,
    })),
    before: summary.before,
    createdAt: at,
    expiresOn,
  };
}

/**
 * How far the nearest trial the alert would close is (km), for the headline ("including one 64 km
 * away"); null when no closing trial has a known distance.
 */
export function nearestClosingKm(alert: Pick<DoorAlert, 'closes'>): number | null {
  let best: number | null = null;
  for (const c of alert.closes) {
    if (c.distanceKm === null || !Number.isFinite(c.distanceKm)) continue;
    if (best === null || c.distanceKm < best) best = c.distanceKm;
  }
  return best;
}

/** Alerts still running today and not dismissed. */
export const activeAlerts = (s: VisitLoopState, today: IsoDate): DoorAlert[] =>
  s.alerts.filter((a) => a.expiresOn >= today && a.dismissedAt === undefined);

/** Adds new alerts; a newer alert for the same class replaces the older one. */
export const withAlerts = (s: VisitLoopState, alerts: readonly DoorAlert[]): VisitLoopState => ({
  ...s,
  alerts: [
    ...alerts,
    ...s.alerts.filter((a) => !alerts.some((n) => n.therapyClass === a.therapyClass)),
  ].slice(0, 10),
});

export const dismissAlert = (s: VisitLoopState, therapyClass: string, at: string) => ({
  ...s,
  alerts: s.alerts.map((a) => (a.therapyClass === therapyClass ? { ...a, dismissedAt: at } : a)),
});

// ---------- the agenda: Visit Loop's own contributions ----------

export interface VisitAgendaInput {
  readonly impacts: readonly FactImpact[];
  readonly calendar: readonly CalendarEntry[];
  readonly nearMisses: readonly NearMiss[];
  readonly alerts: readonly DoorAlert[];
  readonly today: IsoDate;
  /**
   * Other unknown facts that open criteria of Needs-a-conversation trials rely on (the brief's
   * questions with `openIn`), for when no single answer settles a trial yet. Optional.
   */
  readonly openQuestions?: readonly { readonly fact: string; readonly openIn: number }[];
}

export const AGENDA_UNKNOWNS = 5;
export const AGENDA_OPEN = 3;
export const AGENDA_DOORS = 3;

/**
 * Open unknowns from One Fact Away, doors from the Eligibility Calendar and near misses, and the
 * running proactive Door Check alerts (conformance: packages/conformance/visits/agenda-ranking.json).
 */
export function visitContributions(input: VisitAgendaInput): AgendaContribution[] {
  const out: AgendaContribution[] = [];
  for (const a of input.alerts) {
    if (a.expiresOn < input.today || a.dismissedAt !== undefined) continue;
    out.push({
      id: `door:alert:${a.therapyClass}`,
      kind: 'door',
      urgency: 2,
      messageKey: 'visitLoop.agenda.doorAlert',
      params: { drug: a.drug, count: a.closes.length },
      sourceRef: `doorCheck/${a.therapyClass}`,
    });
  }
  for (const i of input.impacts.slice(0, AGENDA_UNKNOWNS)) {
    out.push({
      id: `unknown:${i.fact}`,
      kind: 'unknown',
      urgency: 1,
      messageKey: 'visitLoop.agenda.unknown',
      params: { fact: i.fact, settles: i.settles },
      sourceRef: `oneFactAway/${i.fact}`,
    });
  }
  const asked = new Set(input.impacts.slice(0, AGENDA_UNKNOWNS).map((i) => i.fact));
  for (const q of (input.openQuestions ?? [])
    .filter((x) => !asked.has(x.fact))
    .slice(0, AGENDA_OPEN)) {
    out.push({
      id: `unknown:${q.fact}`,
      kind: 'unknown',
      urgency: 1,
      messageKey: 'visitLoop.agenda.openIn',
      params: { fact: q.fact, count: q.openIn },
      sourceRef: `openQuestion/${q.fact}`,
    });
  }
  const dated = new Set<string>();
  for (const c of input.calendar.slice(0, AGENDA_DOORS)) {
    dated.add(c.nctId);
    out.push({
      id: `door:calendar:${c.nctId}`,
      kind: 'door',
      urgency: 0,
      messageKey: 'visitLoop.agenda.calendar',
      params: { nctId: c.nctId, date: c.date },
      sourceRef: `calendar/${c.nctId}`,
    });
  }
  for (const n of input.nearMisses.filter((x) => !dated.has(x.nctId)).slice(0, AGENDA_DOORS)) {
    out.push({
      id: `door:near:${n.nctId}`,
      kind: 'door',
      urgency: 0,
      messageKey:
        n.reason === 'RESCREENED' ? 'visitLoop.agenda.nearRetest' : 'visitLoop.agenda.nearTime',
      params: { nctId: n.nctId, fact: n.facts[0] ?? '' },
      sourceRef: `nearMiss/${n.nctId}/${n.criterion}`,
    });
  }
  return out;
}

/** The ranked agenda: Visit Loop's items plus every other feature's (rankAgenda). */
export function buildAgenda(
  input: VisitAgendaInput,
  extra: readonly AgendaContribution[] = [],
): AgendaContribution[] {
  return rankAgenda([...visitContributions(input), ...extra]);
}

// ---------- after saving: what the re-screening changed ----------

export interface RescreenSummary {
  /** Trials the incremental re-screening re-checked (MAT-11). */
  readonly rescreened: number;
  /** Trials that are a Possible match now and were not before. */
  readonly nowPossible: number;
}

export function rescreenSummary(
  before: Readonly<Record<string, Group>>,
  after: ScreeningResults,
  rescreened: number,
): RescreenSummary {
  const nowPossible = after.trials.filter(
    (t) => t.group === 'POSSIBLE_MATCH' && before[t.nctId] !== 'POSSIBLE_MATCH',
  ).length;
  return { rescreened, nowPossible };
}

export const groupsOf = (r: ScreeningResults | null | undefined): Record<string, Group> =>
  Object.fromEntries((r?.trials ?? []).map((t) => [t.nctId, t.group]));
