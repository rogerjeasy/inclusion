// Results Before the Call (RBC-04): reading a narrative report (radiology, pathology) on the device.
// The output is never the model's words: it is sentences copied verbatim from the report. The rules
// read the report's own section headers first (IMPRESSION, COMPARISON, …); the on-device model is
// asked only when a report has none, and every sentence it returns must be found in the report
// (whitespace and case aside) or it is dropped. Nothing here interprets: no prognosis, no meaning.
import { squash, unfence } from '../notes/lens';

export interface NarrativeReading {
  /** The report's impression or conclusion (pathology: diagnosis), sentence by sentence. */
  readonly impression: readonly string[];
  /** What the report compares with ("Comparison: CT of 16 October"). */
  readonly comparison: readonly string[];
  /** Sentences that say what changed since last time (new, larger, stable, …), in report order. */
  readonly changes: readonly string[];
  readonly method: 'RULES' | 'DEVICE_MODEL' | 'NONE';
  /** Model sentences dropped because they were not in the report word for word. */
  readonly dropped: number;
}

export const EMPTY_READING: NarrativeReading = {
  impression: [],
  comparison: [],
  changes: [],
  method: 'NONE',
  dropped: 0,
};

const HEADER =
  /(?:^|\n)[ \t]*(impression|conclusions?|diagnosis|final diagnosis|comparison|findings|comment)s?[ \t]*:/gi;

type Section = 'impression' | 'comparison' | 'findings' | 'comment';

const sectionOf = (h: string): Section => {
  const k = h.toLowerCase();
  if (k.startsWith('comparison')) return 'comparison';
  if (k.startsWith('finding')) return 'findings';
  if (k.startsWith('comment')) return 'comment';
  return 'impression';
};

/** The report split into its labelled sections (text after each header, up to the next one). */
export function sectionsOf(text: string): { section: Section; body: string }[] {
  const out: { section: Section; body: string }[] = [];
  const marks = [...text.matchAll(HEADER)];
  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = marks[i + 1]?.index ?? text.length;
    out.push({ section: sectionOf(m[1] ?? ''), body: text.slice(start, end) });
  });
  return out;
}

/** Sentences of a section, each a verbatim span of it (list numbers left off). */
export function sentencesOf(body: string): string[] {
  return body
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z0-9(])/))
    .map((s) => s.replace(/^\s*(?:\d{1,2}[.)]|[-•*])\s+/, '').trim())
    .filter((s) => s.length >= 3);
}

/** Words that state a change against an earlier study. Plain detection, no judgement. */
export const CHANGE_WORDS =
  /\b(new|newly|increas\w*|decreas\w*|enlarg\w*|larger|smaller|grow\w*|shrink\w*|shrunk|stable|unchanged|resolv\w*|interval|previously|prior|no longer|progress\w*|improv\w*|differs?|now)\b/i;

/** Reads the report's own sections. Deterministic: the same report always gives the same reading. */
export function readNarrativeRules(text: string): NarrativeReading {
  const sections = sectionsOf(text);
  const of = (s: Section) =>
    sections.filter((x) => x.section === s).flatMap((x) => sentencesOf(x.body));
  const impression = of('impression');
  const comparison = of('comparison');
  if (impression.length === 0 && comparison.length === 0) return EMPTY_READING;
  // The impression already restates the findings that matter; findings count only without one.
  const changes = [
    ...(impression.length > 0 ? impression : of('findings')),
    ...of('comment'),
  ].filter((s) => CHANGE_WORDS.test(s));
  return {
    impression,
    comparison,
    changes: changes.filter((s, i) => changes.indexOf(s) === i),
    method: 'RULES',
    dropped: 0,
  };
}

const MAX_REPORT_CHARS = 6000;

export function narrativeSchema(): object {
  const list = { type: 'array', items: { type: 'string' }, maxItems: 12 };
  return {
    type: 'object',
    properties: { impression: list, comparison: list },
    required: ['impression', 'comparison'],
  };
}

/** The on-device prompt. The report text is the only private input; the model only copies. */
export function narrativePrompt(text: string): string {
  return [
    'You read one radiology or pathology report. Copy sentences from it. Do not change any word.',
    'Copy into "impression" the sentences that give the report’s impression, conclusion or diagnosis.',
    'Copy into "comparison" the sentences that compare with an earlier study or say what changed.',
    'Do not explain, summarize or add anything. If there is none, return an empty list.',
    '',
    'REPORT',
    text.slice(0, MAX_REPORT_CHARS),
    '',
    'Return JSON: {"impression":["..."],"comparison":["..."]}.',
  ].join('\n');
}

export function narrativePhotoSchema(): object {
  const list = { type: 'array', items: { type: 'string' }, maxItems: 12 };
  return {
    type: 'object',
    properties: {
      title: { type: 'string' },
      date: { type: 'string' },
      labs: {
        type: 'array',
        maxItems: 30,
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            value: { type: 'number' },
            unit: { type: 'string' },
            low: { type: 'number' },
            high: { type: 'number' },
          },
          required: ['name', 'value'],
        },
      },
      impression: list,
      comparison: list,
    },
    required: ['labs', 'impression', 'comparison'],
  };
}

/** The prompt for a photo of a paper report: copy values and sentences as printed. */
export function narrativePhotoPrompt(): string {
  return [
    'This is a photo of one page of a medical report. Copy what is printed. Do not change any word.',
    'If it lists lab tests, copy each into "labs" with its name, number, unit and reference range as printed.',
    'If it is a radiology or pathology report, copy its impression sentences into "impression"',
    'and the sentences that compare with an earlier study into "comparison".',
    'Do not explain or guess.',
    'Return JSON: {"title":"...","date":"YYYY-MM-DD","labs":[{"name":"...","value":0,"unit":"...","low":0,"high":0}],"impression":[],"comparison":[]}.',
  ].join('\n');
}

const strings = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').slice(0, 12) : [];

/**
 * Keeps only sentences found word for word in the report (whitespace and case aside). With no text
 * to check against (a photo where the browser cannot find the words), every sentence is dropped:
 * a sentence that cannot be checked is not shown.
 */
export function quoteChecked(
  sentences: readonly string[],
  text: string | null,
): { kept: string[]; dropped: number } {
  const hay = text === null ? null : squash(text);
  const kept: string[] = [];
  let dropped = 0;
  for (const raw of sentences) {
    const s = raw.trim().slice(0, 400);
    if (hay === null || s.length < 8 || !hay.includes(squash(s))) dropped++;
    else if (!kept.includes(s)) kept.push(s);
  }
  return { kept, dropped };
}

/** Validates the model's reply against the report text. */
export function validateNarrative(reply: string, text: string | null): NarrativeReading {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(unfence(reply)) as Record<string, unknown>;
  } catch {
    return EMPTY_READING;
  }
  if (typeof payload !== 'object' || payload === null) return EMPTY_READING;
  const imp = quoteChecked(strings(payload.impression), text);
  const comp = quoteChecked(strings(payload.comparison), text);
  const all = [...imp.kept, ...comp.kept];
  return {
    impression: imp.kept,
    comparison: comp.kept,
    changes: all.filter((s, i) => CHANGE_WORDS.test(s) && all.indexOf(s) === i),
    method: imp.kept.length + comp.kept.length > 0 ? 'DEVICE_MODEL' : 'NONE',
    dropped: imp.dropped + comp.dropped,
  };
}
