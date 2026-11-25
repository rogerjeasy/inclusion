// Optional polishing of the agenda's wording (Visit Loop, hybrid split: "on-device"). The agenda is
// ranked and worded by deterministic code; when the patient asks, the ON-DEVICE model may rephrase
// each line so it reads more naturally. The lines carry the patient's facts, so the prompt goes only
// to the device-only port. The validator fails closed, line by line: a rewrite is kept only when it
// keeps every number and every protected value (fact, trial ID, medicine, date) of the original,
// adds no promise of eligibility, and stays short; otherwise the original wording stands.
// The shared brief never carries polished text: the care team reads catalog keys in its own language.
// Conformance: packages/conformance/visits/agenda-polish.json.

/** One agenda line as the patient reads it, and the values a rewrite must keep verbatim. */
export interface AgendaLine {
  readonly id: string;
  readonly text: string;
  /** Displayed values (fact names, trial IDs, medicine names, dates) that must appear unchanged. */
  readonly keep: readonly string[];
}

export const POLISH_LANGUAGES: Readonly<Record<string, string>> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
};

export const MAX_POLISH_LINES = 20;
export const MIN_POLISHED_CHARS = 8;
export const MAX_POLISHED_CHARS = 280;

/** Words a rewrite may not introduce (invariant I7: never "eligible", never a guarantee). */
const BANNED_STEMS = ['eligib', 'éligib', 'elegib', 'berechtigt', 'guarant', 'garant'];

/** The device-only prompt. Null when there is nothing to polish or the language is unknown. */
export function polishPrompt(lines: readonly AgendaLine[], language: string): string | null {
  const name = POLISH_LANGUAGES[language];
  const use = lines.slice(0, MAX_POLISH_LINES);
  if (!name || use.length === 0) return null;
  return [
    `You polish the wording of a patient's questions for a medical visit, in ${name}.`,
    'Rewrite each line so it sounds warm, clear and natural, at a grade 6 to 8 reading level.',
    'Keep the meaning of each line. Keep every number, date, trial ID, test name and medicine name exactly as written.',
    'Do not add facts, advice or new questions. Do not say that anyone is eligible.',
    'Answer with JSON only: {"items":[{"id":"...","text":"..."}]}, one item per line, with the same ids.',
    'Lines:',
    ...use.map((l) => `[${l.id}] ${l.text}`),
  ].join('\n');
}

/** The JSON schema the device model answers in. */
export function polishSchema(): object {
  return {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: { type: 'string' }, text: { type: 'string' } },
          required: ['id', 'text'],
        },
      },
    },
    required: ['items'],
  };
}

const digitRuns = (s: string): Set<string> => new Set(s.match(/[0-9]+/g) ?? []);

const sameSet = (a: Set<string>, b: Set<string>): boolean =>
  a.size === b.size && [...a].every((x) => b.has(x));

/**
 * The rewrites that keep everything the original says, by line ID; lines without a valid rewrite
 * are absent (the original wording is shown). Never throws.
 */
export function validatePolish(
  lines: readonly AgendaLine[],
  reply: unknown,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof reply !== 'object' || reply === null) return out;
  const items = (reply as { items?: unknown }).items;
  if (!Array.isArray(items)) return out;
  const byId = new Map(lines.slice(0, MAX_POLISH_LINES).map((l) => [l.id, l]));
  for (const it of items) {
    if (typeof it !== 'object' || it === null) continue;
    const { id, text: raw } = it as { id?: unknown; text?: unknown };
    if (typeof id !== 'string' || typeof raw !== 'string') continue;
    const line = byId.get(id);
    if (!line || id in out) continue;
    const text = raw.replace(/[ \t\r\n]+/g, ' ').trim();
    if (text.length < MIN_POLISHED_CHARS || text.length > MAX_POLISHED_CHARS) continue;
    if (/[{}<>]/.test(text)) continue;
    if (!sameSet(digitRuns(text), digitRuns(line.text))) continue;
    const lower = text.toLowerCase();
    if (!line.keep.every((k) => k === '' || lower.includes(k.toLowerCase()))) continue;
    const before = line.text.toLowerCase();
    if (BANNED_STEMS.some((s) => lower.includes(s) && !before.includes(s))) continue;
    out[id] = text;
  }
  return out;
}
