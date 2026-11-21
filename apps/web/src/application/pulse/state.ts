// Daily Pulse state: kept inside the patient's encrypted vault record (PatientState.pulse), so a
// Panic Wipe, a profile switch or a new demo instance treats it exactly like every other fact.
// Pure helpers: every change returns a new state.
import {
  cleanTemperature,
  type CheckIn,
  type IsoDate,
  type PulseItem,
  type Ratings,
  type StoredTriage,
} from '../../domain';

/** The clinic's numbers, set at onboarding or in settings. Never leaves the device. */
export interface ClinicContact {
  readonly name?: string;
  /** Shown first on every RED card. */
  readonly afterHours: string;
  readonly daytime?: string;
}

export interface PulseReminder {
  readonly enabled: boolean;
  /** Local time, HH:MM. */
  readonly time: string;
  /** The day the quiet notification was last shown (one per day at most). */
  readonly lastShownOn?: IsoDate;
}

/** A drift proposal the patient set aside: not asked again for a week. */
export interface DriftDismissal {
  readonly fact: string;
  readonly value: number;
  readonly until: IsoDate;
}

export interface PulseState {
  readonly v: 1;
  readonly checkins: readonly CheckIn[];
  readonly clinic?: ClinicContact;
  readonly reminder?: PulseReminder;
  readonly dismissed?: readonly DriftDismissal[];
  /** The synthetic patient whose demo history was added (once per demo instance). */
  readonly seededFrom?: string;
}

export const EMPTY_PULSE: PulseState = { v: 1, checkins: [] };
/** About a year of daily check-ins; older ones are dropped. */
export const MAX_CHECKINS = 400;
export const DEFAULT_REMINDER_TIME = '19:00';

const SCORE = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4;

function parseRatings(raw: unknown): Ratings {
  if (typeof raw !== 'object' || raw === null) return {};
  const out: Record<string, Record<string, number>> = {};
  for (const [s, r] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof r !== 'object' || r === null) continue;
    const kept = Object.fromEntries(
      Object.entries(r as Record<string, unknown>).filter(
        (e): e is [string, number] => SCORE(e[1]) && e[1] > 0,
      ),
    );
    if (Object.keys(kept).length > 0) out[s] = kept;
  }
  return out as Ratings;
}

/** Narrows what came out of the vault; anything damaged is dropped, never guessed. */
export function parsePulse(raw: unknown): PulseState {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PULSE;
  const r = raw as Partial<PulseState>;
  if (r.v !== 1 || !Array.isArray(r.checkins)) return EMPTY_PULSE;
  const checkins = r.checkins.flatMap((c): CheckIn[] => {
    if (typeof c !== 'object' || c === null) return [];
    if (typeof c.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return [];
    const t = typeof c.temperatureC === 'number' ? cleanTemperature(c.temperatureC) : null;
    return [
      {
        date: c.date,
        at: typeof c.at === 'string' ? c.at : `${c.date}T12:00:00.000Z`,
        ratings: parseRatings(c.ratings),
        ...(t !== null && { temperatureC: t }),
        ...(typeof c.note === 'string' && c.note !== '' && { note: c.note }),
        ...(Array.isArray(c.items) && { items: c.items }),
        ...(c.triage !== undefined && { triage: c.triage }),
      },
    ];
  });
  return { ...r, v: 1, checkins: sortCheckins(checkins) };
}

const sortCheckins = (xs: readonly CheckIn[]): CheckIn[] =>
  [...xs].sort((a, b) => a.date.localeCompare(b.date));

export interface CheckInDraft {
  readonly ratings: Ratings;
  readonly temperatureC?: number;
  readonly note?: string;
  readonly items?: readonly PulseItem[];
}

/** Saves the day's check-in (replacing an earlier one that day) with the triage that was shown. */
export function upsertCheckIn(
  s: PulseState,
  checkin: CheckIn & { readonly triage: StoredTriage },
): PulseState {
  const rest = s.checkins.filter((c) => c.date !== checkin.date);
  return { ...s, checkins: sortCheckins([...rest, checkin]).slice(-MAX_CHECKINS) };
}

export function checkInOn(s: PulseState, date: IsoDate): CheckIn | undefined {
  return s.checkins.find((c) => c.date === date);
}

/** A US or international phone number a person might type: digits, spaces, + ( ) - . only. */
export function cleanPhone(raw: string): string | null {
  const t = raw.trim().slice(0, 32);
  const digits = t.replace(/\D/g, '');
  return /^[+\d\s().-]+$/.test(t) && digits.length >= 3 && digits.length <= 15 ? t : null;
}

/** The `tel:` link for a number (digits and a leading + only). */
export const telHref = (phone: string): string =>
  `tel:${phone.trim().startsWith('+') ? '+' : ''}${phone.replace(/\D/g, '')}`;
