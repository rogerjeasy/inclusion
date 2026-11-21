// INTEGRATION POINT (Visit Loop agenda). Each feature that raises items for the next visit adds
// ONE contributor here; VisitLoopProvider ranks every item with rankAgenda (agendaContribution.ts).
//
//   Daily Pulse:            symptoms, kind 'symptom', urgency from its deterministic triage rules
//   Results Before the Call: results flagged for questions, kind 'result'
//
// A contributor is pure: (ctx: { state, insights, today }) => AgendaContribution[]. It must not
// throw (a throwing contributor is skipped) and must use catalog keys for its messages.
import type { AgendaContributor } from './agendaContribution';

export const AGENDA_CONTRIBUTORS: readonly AgendaContributor[] = [
  // dailyPulseAgenda,     ← Daily Pulse plugs in here
  // resultsAgenda,        ← Results Before the Call plugs in here
];
