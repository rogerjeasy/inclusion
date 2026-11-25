// Daily Pulse conformance (packages/conformance/triage): the same vectors run on Android
// (:domain:test) and iOS (swift test in InclusionDomain), so all three triage engines agree.
import { loadTriageProgram, loadTriageVectors } from '@inclusion/conformance';
import { describe, expect, it } from 'vitest';
import {
  driftProposals,
  fahrenheitToCelsius,
  fatigueStreak,
  parseTriageProgram,
  poundsToKg,
  symptomStory,
  triage,
  weightChange,
  type CheckIn,
  type Ratings,
} from '../../domain';
import { pulseAgendaItems } from './agenda';

const program = parseTriageProgram(loadTriageProgram());

describe('Daily Pulse conformance vectors', () => {
  it('loads the shipped triage program', () => expect(program).not.toBeNull());

  for (const v of loadTriageVectors()) {
    it(`${v.id}: ${v.description}`, () => {
      if (!program) throw new Error('no program');
      const checkins: CheckIn[] = v.checkins.map((c) => ({
        date: c.date,
        at: `${c.date}T12:00:00.000Z`,
        ratings: c.ratings as Ratings,
        ...(c.temperatureC !== undefined && { temperatureC: c.temperatureC }),
        ...(c.weightKg !== undefined && { weightKg: c.weightKg }),
      }));
      const result = triage(program, checkins, v.today);
      expect(result.level).toBe(v.expect.level);
      expect(result.fired.map((f) => f.id)).toEqual(v.expect.rules);
      expect(result.tips.map((t) => t.id)).toEqual(v.expect.tips);
      expect(fatigueStreak(checkins, v.today)).toBe(v.expect.fatigueStreak);
      expect(
        driftProposals(checkins, v.today, v.currentEcog).map(({ fact, value, days }) => ({
          fact,
          value,
          days,
        })),
      ).toEqual(v.expect.drift);
      expect(
        pulseAgendaItems(checkins, v.today).map(({ id, kind, urgency, messageKey }) => ({
          id,
          kind,
          urgency,
          messageKey,
        })),
      ).toEqual(v.expect.agenda);
      const story = symptomStory(checkins, v.today);
      expect({
        logged: story.logged,
        feverDays: story.temperature.feverDays,
        maxTemperature: story.temperature.max,
        symptoms: story.symptoms.map((s) => s.symptom),
      }).toEqual(v.expect.story);
      if (v.expect.weight) {
        const w = weightChange(checkins, v.today);
        expect(w && { fromKg: w.fromKg, toKg: w.toKg, lossPercent: w.lossPercent }).toEqual(
          v.expect.weight,
        );
      }
      for (const [f, c] of v.fahrenheit ?? []) expect(fahrenheitToCelsius(f)).toBe(c);
      for (const [lb, kg] of v.pounds ?? []) expect(poundsToKg(lb)).toBe(kg);
    });
  }
});
