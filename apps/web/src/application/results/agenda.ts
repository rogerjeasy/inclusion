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
  // Newest first: each lab test is asked about once, from the newest delivery that has it, so an
  // older value never repeats or contradicts a newer one (an ANC back in range drops "outside").
  const shown = recent
    .filter((d) => d.status !== 'HELD')
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const labsCovered = new Set<string>();
  let labTrialsAsked = false;
  let doorsShown = false;
  for (const d of shown) {
    for (const q of deliveryQuestions(d, results.labs)) {
      const [kind, code] = q.id.split(':');
      if ((kind === 'outside' || kind === 'trend') && code !== undefined && labsCovered.has(code))
        continue;
      if (q.key === 'inbox.q.labTrials') {
        if (labTrialsAsked) continue;
        labTrialsAsked = true;
      }
      out.push({
        id: `results:${q.id}`,
        kind: q.key === 'inbox.q.labTrials' ? 'door' : 'result',
        urgency: URGENCY[q.key] ?? 1,
        messageKey: q.key,
        params: q.params,
        sourceRef: d.id,
      });
    }
    for (const l of d.labs) labsCovered.add(l.code);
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
    // Doors: only the newest delivery that moved any, which reflects the facts as they are now.
    const moved = d.doors && (d.doors.closed.length > 0 || d.doors.opened.length > 0);
    if (!moved || doorsShown || !d.doors) continue;
    doorsShown = true;
    if (d.doors.closed.length > 0)
      out.push({
        id: `results:closed:${d.id}`,
        kind: 'door',
        urgency: 2,
        messageKey: 'inbox.agenda.doorsClosed',
        params: { count: d.doors.closed.length },
        sourceRef: d.doors.closed.map((x) => x.nctId).join(','),
      });
    if (d.doors.opened.length > 0)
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
