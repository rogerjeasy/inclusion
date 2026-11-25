// Daily Pulse → Hearth: the days a caregiver sees. Each of the last PULSE_SHARE_DAYS days with a
// check-in becomes one field of the circle's `pulse` document: the triage level shown that day and
// the worst rating of each symptom felt (and the temperature, when one was taken). The patient's own
// words, the quotes read from them and any note never leave the device.
import {
  lastDays,
  parsePulseDay,
  PULSE_SHARE_DAYS,
  SYMPTOMS,
  worst,
  type CheckIn,
} from '../../domain';
import type { PulseDay } from '../../domain';

export function pulseDay(c: CheckIn): PulseDay {
  const w: Record<string, number> = {};
  for (const s of SYMPTOMS) {
    const n = worst(c, s);
    if (n > 0) w[s] = n;
  }
  return {
    ...(c.triage && { level: c.triage.level }),
    worst: w,
    ...(c.temperatureC !== undefined && { temperatureC: c.temperatureC }),
  };
}

/** The days to share, by local date (the newest check-in of a day wins). */
export function pulseDays(checkins: readonly CheckIn[], today: string): Record<string, PulseDay> {
  const window = new Set(lastDays(today, PULSE_SHARE_DAYS));
  const newest = new Map<string, CheckIn>();
  for (const c of checkins) {
    if (!window.has(c.date)) continue;
    const prev = newest.get(c.date);
    if (!prev || prev.at <= c.at) newest.set(c.date, c);
  }
  const out: Record<string, PulseDay> = {};
  for (const [date, c] of newest) {
    const day = pulseDay(c);
    if (parsePulseDay(day)) out[date] = day;
  }
  return out;
}

/** The shared days as a caregiver reads them, newest first. */
export function sharedPulseDays(
  values: Readonly<Record<string, unknown>>,
): { readonly date: string; readonly day: PulseDay }[] {
  return Object.entries(values)
    .flatMap(([date, v]) => {
      const day = parsePulseDay(v);
      return day ? [{ date, day }] : [];
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
