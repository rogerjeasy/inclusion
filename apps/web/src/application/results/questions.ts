// Questions for the care team (RBC-04): a fixed set of neutral templates, filled deterministically.
// The model never writes a question. No template interprets a result or hints at a prognosis; each
// asks the care team to explain, because only they can (AGENTS.md §4.8).
import {
  flagOf,
  publicTest,
  trendOf,
  type IsoDate,
  type LabValue,
  type ResultDoorChanges,
} from '../../domain';
import type { MessageKey, Params } from '../i18n';
import { nextVisit, parseVisitLoop } from '../patient/visitLoop';
import { reportSegments } from './reportTerms';
import type { Delivery, ReadReport } from './state';

export interface ResultQuestion {
  /** Stable id: template + what it is about. */
  readonly id: string;
  readonly key: MessageKey;
  readonly params: Params;
}

const MAX_QUOTE = 140;
const clip = (s: string) => (s.length > MAX_QUOTE ? `${s.slice(0, MAX_QUOTE - 1).trimEnd()}…` : s);
const abbr = (code: string) => publicTest(code)?.abbr ?? code;

/** Questions for one narrative report. */
export function reportQuestions(r: ReadReport): ResultQuestion[] {
  const ref = r.ref ?? `${r.code}:${r.date}`;
  const out: ResultQuestion[] = [];
  const change = r.reading.changes[0];
  if (change)
    out.push({ id: `change:${ref}`, key: 'inbox.q.whatChanged', params: { quote: clip(change) } });
  if (r.reading.comparison.length > 0 || r.reading.changes.length > 0)
    out.push({ id: `compare:${ref}`, key: 'inbox.q.compareLast', params: {} });
  const words = new Set<string>();
  for (const s of [...r.reading.impression, ...r.reading.changes])
    for (const seg of reportSegments(s))
      if (
        seg.term &&
        'report' in seg.term &&
        !['impression', 'comparison'].includes(seg.term.report)
      )
        words.add(seg.text.toLowerCase());
  for (const w of [...words].slice(0, 2))
    out.push({ id: `term:${ref}:${w}`, key: 'inbox.q.term', params: { term: w } });
  out.push({ id: `next:${ref}`, key: 'inbox.q.nextSteps', params: {} });
  out.push({ id: `trials:${ref}`, key: 'inbox.q.trials', params: {} });
  return out;
}

/** Questions for a delivery's new lab values, against the patient's history. */
export function labQuestions(
  labs: readonly LabValue[],
  history: readonly LabValue[],
  doors?: ResultDoorChanges,
): ResultQuestion[] {
  const out: ResultQuestion[] = [];
  const seen = new Set<string>();
  for (const l of labs) {
    if (seen.has(l.code)) continue;
    seen.add(l.code);
    const flag = flagOf(l);
    if (flag === 'LOW' || flag === 'HIGH')
      out.push({
        id: `outside:${l.code}:${l.date}`,
        key: 'inbox.q.labOutside',
        params: { test: abbr(l.code) },
      });
    const c = trendOf(
      history.filter((h) => h.date <= l.date),
      l.code,
    ).change;
    if (c && c.kind !== 'FIRST' && c.kind !== 'SAME' && c.from !== undefined)
      out.push({
        id: `trend:${l.code}:${l.date}`,
        key: 'inbox.q.labChange',
        params: { test: abbr(l.code), from: c.from, to: c.to },
      });
  }
  if (doors && doors.rules.length > 0)
    out.push({ id: `doors:${labs[0]?.date ?? ''}`, key: 'inbox.q.labTrials', params: {} });
  return out;
}

/** Every question for one delivery, without repeats. */
export function deliveryQuestions(d: Delivery, history: readonly LabValue[]): ResultQuestion[] {
  const all = [...labQuestions(d.labs, history, d.doors), ...d.reports.flatMap(reportQuestions)];
  return all.filter((q, i) => all.findIndex((o) => o.id === q.id) === i);
}

/** Longest clinician name shown in the heading (the rest is cut with an ellipsis). */
const MAX_NAME = 60;

/**
 * The questions' heading: "Questions for Dr. Patel" when the next visit names who it is with (as
 * the patient typed it in Visits), otherwise "Questions for your care team".
 */
export function questionsHeading(
  visitLoop: unknown,
  today: IsoDate,
): { readonly key: MessageKey; readonly params: Params } {
  const name = nextVisit(parseVisitLoop(visitLoop), today)?.clinician.replace(/\s+/g, ' ').trim();
  if (!name) return { key: 'inbox.questions.title', params: {} };
  const clipped = name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1).trimEnd()}…` : name;
  return { key: 'inbox.questions.titleFor', params: { name: clipped } };
}
