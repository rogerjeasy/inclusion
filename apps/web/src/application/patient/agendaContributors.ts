// The Visit Loop agenda's contributors. Each feature that raises items for the next visit adds ONE
// contributor here; VisitLoopProvider ranks every item with rankAgenda (agendaContribution.ts).
//
//   Daily Pulse:             symptoms, kind 'symptom', urgency from its deterministic triage rules
//   Results Before the Call: results flagged for questions and the doors they moved
//
// A contributor is pure: (ctx: { state, insights, today }) => AgendaContribution[]. It must not
// throw (a throwing contributor is skipped) and must use catalog keys for its messages. Each one is
// an arrow so the feature modules are read at call time, not while this module loads.
import type { AgendaContributor } from './agendaContribution';
import { pulseAgendaItems } from '../pulse/agenda';
import { resultsAgendaItems } from '../results/agenda';

/** Daily Pulse: the last two weeks of check-ins (red flags, amber symptoms, activity drift). */
export const dailyPulseAgenda: AgendaContributor = ({ state, today }) =>
  pulseAgendaItems(state.pulse?.checkins ?? [], today);

/** Results Before the Call: held, unread and question-worthy results, and the doors they moved. */
export const resultsAgenda: AgendaContributor = ({ state, today }) =>
  resultsAgendaItems(state.results, new Date(`${today}T12:00:00Z`));

export const AGENDA_CONTRIBUTORS: readonly AgendaContributor[] = [dailyPulseAgenda, resultsAgenda];
