// Daily Pulse → visit agenda (Visit Loop integration point). Deterministic: fever episodes first,
// then each symptom rated "moderate" or worse in the last two weeks, then weight lost over the last
// 30 days, then a run of tiring days (a question about daily activity, which some trials ask about
// as ECOG).
import {
  FEVER_C,
  SYMPTOMS,
  WEIGHT_WINDOW_DAYS,
  fatigueStreak,
  lastDays,
  weightChange,
  worst,
  type CheckIn,
  type IsoDate,
} from '../../domain';
import type { AgendaContribution, AgendaUrgency } from '../patient/agendaContribution';

export const AGENDA_WINDOW_DAYS = 14;
/** Tiring days in a row before the agenda asks about daily activity. */
export const ACTIVITY_STREAK_DAYS = 3;
/**
 * Weight lost (percent of the first weight in the window) before the agenda raises it: 5% is where
 * CTCAE starts grading weight loss (grade 1), 10% is grade 2 and asks sooner.
 */
export const WEIGHT_LOSS_PERCENT = 5;
export const WEIGHT_LOSS_SOONER_PERCENT = 10;

/**
 * The agenda items from the check-ins of the last two weeks. `now` is the device's local date
 * (YYYY-MM-DD; a longer ISO timestamp is cut to its date).
 */
export function pulseAgendaItems(checkins: readonly CheckIn[], now: string): AgendaContribution[] {
  const today: IsoDate = now.slice(0, 10);
  const window = new Set(lastDays(today, AGENDA_WINDOW_DAYS));
  const recent = checkins
    .filter((c) => window.has(c.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const out: AgendaContribution[] = [];

  const fevers = recent.filter(
    (c) => c.temperatureC !== undefined && Math.round(c.temperatureC * 10) >= FEVER_C * 10,
  );
  const lastFever = fevers.at(-1);
  if (lastFever) {
    out.push({
      id: 'pulse-fever',
      kind: 'symptom',
      urgency: 3,
      messageKey: 'pulse.agenda.fever',
      params: {
        days: fevers.length,
        max: Math.max(...fevers.map((c) => c.temperatureC ?? 0)),
        date: lastFever.date,
      },
      sourceRef: `pulse:checkin:${lastFever.date}`,
    });
  }

  for (const symptom of SYMPTOMS) {
    const rated = recent.map((c) => worst(c, symptom));
    const days = rated.filter((v) => v >= 2).length;
    if (days === 0) continue;
    const max = Math.max(...rated);
    const urgency: AgendaUrgency = max >= 3 ? 2 : 1;
    out.push({
      id: `pulse-symptom-${symptom}`,
      kind: 'symptom',
      urgency,
      messageKey: `pulse.agenda.symptoms.${symptom}`,
      params: { days, window: AGENDA_WINDOW_DAYS },
      sourceRef: `pulse:symptom:${symptom}`,
    });
  }

  const weight = weightChange(checkins, today);
  if (weight && weight.lossPercent >= WEIGHT_LOSS_PERCENT) {
    out.push({
      id: 'pulse-weight',
      kind: 'symptom',
      urgency: weight.lossPercent >= WEIGHT_LOSS_SOONER_PERCENT ? 2 : 1,
      messageKey: 'pulse.agenda.weight',
      params: {
        percent: weight.lossPercent,
        from: weight.fromKg,
        to: weight.toKg,
        date: weight.fromDate,
        window: WEIGHT_WINDOW_DAYS,
      },
      sourceRef: 'pulse:trend:weight',
    });
  }

  const streak = fatigueStreak(checkins, today);
  if (streak >= ACTIVITY_STREAK_DAYS) {
    out.push({
      id: 'pulse-activity',
      kind: 'unknown',
      urgency: 1,
      messageKey: 'pulse.agenda.activity',
      params: { days: streak },
      sourceRef: 'pulse:trend:activity',
    });
  }

  // Stable: equal urgency keeps the order above.
  return out
    .map((item, i) => ({ item, i }))
    .sort((a, b) => b.item.urgency - a.item.urgency || a.i - b.i)
    .map(({ item }) => item);
}
