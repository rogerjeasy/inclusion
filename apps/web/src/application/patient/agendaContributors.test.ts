// The Visit Loop agenda hears from Daily Pulse and Results Before the Call (integration).
import { loadTriageProgram } from '@inclusion/conformance';
import { describe, expect, it } from 'vitest';
import { parseTriageProgram } from '../../domain';
import { samplePulse } from '../pulse/samples';
import { AGENDA_CONTRIBUTORS, dailyPulseAgenda, resultsAgenda } from './agendaContributors';
import type { AgendaContext } from './agendaContribution';
import type { PatientState } from './state';

const program = parseTriageProgram(loadTriageProgram());
const today = '2026-11-21';

function ctx(state: Partial<PatientState>): AgendaContext {
  return { state: state as PatientState, insights: null, today };
}

describe('agenda contributors', () => {
  it('registers Daily Pulse and Results', () => {
    expect(AGENDA_CONTRIBUTORS).toEqual([dailyPulseAgenda, resultsAgenda]);
  });

  it("puts Rosa's fever red flag on the agenda as a symptom to call about", () => {
    if (!program) throw new Error('no triage program');
    const items = dailyPulseAgenda(ctx({ pulse: samplePulse('rosa', today, program) }));
    expect(items.some((i) => i.kind === 'symptom' && i.urgency === 3)).toBe(true);
  });

  it('adds nothing for a patient with no check-ins and no results', () => {
    expect(dailyPulseAgenda(ctx({}))).toEqual([]);
    expect(resultsAgenda(ctx({}))).toEqual([]);
  });
});
