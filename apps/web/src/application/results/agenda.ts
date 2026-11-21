// Results Before the Call → the visit agenda (Visit Loop). Pure: what the new results add to the
// next visit's list, in the shared AgendaContribution shape. Results the patient chose to hear from
// their team first (calm mode) are not spelled out: one item reminds them to ask.
import type { AgendaContribution, AgendaUrgency } from '../patient/agendaContribution';
import { deliveryQuestions } from './questions';
import type { ResultsVault } from './state';

/** Deliveries older than this are left off the agenda. */
export const RESULTS_AGENDA_WINDOW_DAYS = 60;

const URGENCY: Readonly<Record<string, AgendaUrgency>> = {
  'inbox.q.labOutside': 2,
  'inbox.q.whatChanged': 2,
  'inbox.q.labChange': 1,
  'inbox.q.labTrials': 1,
  'inbox.q.compareLast': 1,
  'inbox.q.term': 0,
  'inbox.q.nextSteps': 1,
  'inbox.q.trials': 1,
};

export function resultsAgendaItems(
  results: ResultsVault | null | undefined,
  now: Date,
): AgendaContribution[] {
  if (!results) return [];
  const since = now.getTime() - RESULTS_AGENDA_WINDOW_DAYS * 86_400_000;
  const recent = results.deliveries.filter((d) => {
    const at = Date.parse(d.at);
    return Number.isFinite(at) && at >= since;
  });
  const out: AgendaContribution[] = [];
  const held = recent.filter((d) => d.status === 'HELD');
  if (held.length > 0)
    out.push({
      id: 'results:held',
      kind: 'result',
      urgency: 1,
      messageKey: 'inbox.agenda.held',
      params: { count: held.length },
      sourceRef: held.map((d) => d.id).join(','),
    });
  for (const d of recent) {
    if (d.status === 'HELD') continue;
    for (const q of deliveryQuestions(d, results.labs))
      out.push({
        id: `results:${q.id}`,
        kind: q.key === 'inbox.q.labTrials' ? 'door' : 'result',
        urgency: URGENCY[q.key] ?? 1,
        messageKey: q.key,
        params: q.params,
        sourceRef: d.id,
      });
    for (const r of d.reports)
      if (r.reading.method === 'NONE')
        out.push({
          id: `results:unread:${r.ref ?? `${r.code}:${r.date}`}`,
          kind: 'unknown',
          urgency: 1,
          messageKey: 'inbox.agenda.unread',
          params: { date: r.date },
          sourceRef: d.id,
        });
    if (d.doors && d.doors.closed.length > 0)
      out.push({
        id: `results:closed:${d.id}`,
        kind: 'door',
        urgency: 2,
        messageKey: 'inbox.agenda.doorsClosed',
        params: { count: d.doors.closed.length },
        sourceRef: d.doors.closed.map((x) => x.nctId).join(','),
      });
    if (d.doors && d.doors.opened.length > 0)
      out.push({
        id: `results:opened:${d.id}`,
        kind: 'door',
        urgency: 1,
        messageKey: 'inbox.agenda.doorsOpened',
        params: { count: d.doors.opened.length },
        sourceRef: d.doors.opened.map((x) => x.nctId).join(','),
      });
  }
  const unique = out.filter((x, i) => out.findIndex((o) => o.id === x.id) === i);
  return unique.sort((a, b) => b.urgency - a.urgency || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
