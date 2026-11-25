// The optional Crossroads narrative: a plain-language paragraph written by the on-device model
// (ONLY_ON_DEVICE, through the DeviceModelPort) strictly from the computed table. The model sees
// only the table's cells (no facts, no records) and must cite a cell ID in every sentence. Nothing
// it writes is trusted: a sentence without a valid citation, with a number its cells don't hold,
// or with advice, prognosis or a verdict is dropped (fail closed, like Trial Q&A). With no
// sentence left, or no device model, the screen shows the template text instead.
import type { Language } from '../i18n';
import { CELL_ROWS, cellIndex, type ComparisonTable, type PathColumn } from './table';

export const MAX_NARRATIVE_SENTENCES = 6;
const MAX_SENTENCE = 260;

export interface NarrativeSentence {
  readonly text: string;
  readonly cites: readonly string[];
}

const LANGUAGE_NAME: Readonly<Record<Language, string>> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
};

/** What a row means, for the model (English; the cell values are codes, numbers and dates). */
const ROW_MEANING: Readonly<Record<(typeof CELL_ROWS)[number], string>> = {
  open: 'trials open today',
  closed: 'of those, trials that would close',
  after: 'trials still open if the path stops working',
  dates: 'trials that would open later on a date',
  start: 'start date',
  stop: 'date the path is assumed to stop working',
  visits: 'study visits per month',
  trip: 'travel minutes for each round trip to the study site',
  travel: 'travel minutes per month',
  distance: 'km to the nearest study site',
  biopsy: 'new biopsy',
  placebo: 'placebo',
};

function pathName(c: PathColumn): string {
  switch (c.kind) {
    case 'THERAPY':
      return `standard therapy now (${c.therapyClass ?? 'unknown class'})`;
    case 'TRIAL':
      return `join trial ${c.nctId ?? ''} now`;
    case 'TRIAL_ON_DATE':
      return `trial ${c.nctId ?? ''} from its calendar date`;
    case 'WATCH':
      return 'wait and watch';
  }
}

export function narrativeSchema(): object {
  return {
    type: 'object',
    properties: {
      sentences: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            cites: { type: 'array', items: { type: 'string' } },
          },
          required: ['text', 'cites'],
        },
      },
    },
    required: ['sentences'],
  };
}

/** The prompt: the table's cells only, each with its ID. Nothing else about the patient. */
export function narrativePrompt(table: ComparisonTable, language: Language): string {
  const lines: string[] = [];
  for (const c of table.columns) {
    if (c.status !== 'OK') continue;
    lines.push(`Path ${c.letter}: ${pathName(c)}`);
    for (const row of CELL_ROWS) {
      const cell = c.cells[row];
      if (cell.value !== null) lines.push(`${cell.id} (${ROW_MEANING[row]}): ${cell.value}`);
    }
  }
  return [
    'You describe a table that compares possible paths after a cancer scan, for a conversation',
    'with an oncologist. Use ONLY the cells below.',
    `Each path is assumed to stop working after ${table.stopAfterMonths} months.`,
    'Rules:',
    '- Write 2 to 5 short, plain sentences (grade 6 reading level).',
    `- Write in ${LANGUAGE_NAME[language]}.`,
    '- Every sentence must list in "cites" the IDs (like "A.closed") of the cells it uses.',
    '- Never recommend, rank or prefer a path. Never say better, best, should, or which to choose.',
    '- Never mention survival, response, how well a treatment works, or whether the reader can join a trial.',
    '- Only use numbers and dates that appear in the cited cells.',
    '',
    'CELLS',
    ...lines,
    '',
    'Return JSON: {"sentences":[{"text":"...","cites":["A.closed"]}]}',
  ].join('\n');
}

/**
 * A word character in any script. `\b` and `\w` are ASCII-only in JavaScript, so "éligible" or
 * "Überleben" after a space never matched them; these edges hold for every letter, the same as
 * the ICU regexes on Android and iOS.
 */
const WORD = '[\\p{L}\\p{N}_]';
const words = (alternatives: string): RegExp =>
  new RegExp(`(?<!${WORD})(?:${alternatives.replaceAll('\\w', WORD)})(?!${WORD})`, 'iu');

/**
 * Advice, ranking, prognosis or a verdict about the reader, in the five app languages. The same
 * word lists are in Kotlin and Swift; the shared vectors (packages/conformance/crossroads) hold
 * replies all three platforms must drop.
 */
export const FORBIDDEN_WORDS: readonly string[] = [
  'recommend\\w*|should|best|better|worse|prefer\\w*|ideal|optimal|choose|wisest',
  'survival|survive|efficacy|effective\\w*|response rate|cure\\w*|prognosis|life expectancy',
  'eligible|ineligible|qualif\\w+',
  'recommand\\w*|devriez|meilleur\\w*|pire|survie|efficacit\\w*|éligible',
  'recomiend\\w*|recomend\\w*|debería\\w*|mejor\\w*|peor|supervivencia|eficacia|elegible',
  'empfehl\\w*|sollten|besser\\w*|beste\\w*|schlechter\\w*|überleben\\w*|wirksam\\w*|geeignet',
  'raccomand\\w*|dovrebbe|miglior\\w*|peggior\\w*|sopravvivenza|efficacia|idone\\w*',
];
const FORBIDDEN: readonly RegExp[] = FORBIDDEN_WORDS.map(words);

function unfence(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  return m ? (m[1] ?? '').trim() : t;
}

/** Numbers in a sentence, ignoring path letters and cell IDs. */
const numbersIn = (s: string): string[] => s.match(/\d+(?:[.,]\d+)?/g) ?? [];

/**
 * Keeps only the sentences that cite real cells and quote nothing else. Returns [] when the reply
 * is malformed or no sentence survives (the caller then shows the template).
 */
export function validateNarrative(reply: string, table: ComparisonTable): NarrativeSentence[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfence(reply));
  } catch {
    return [];
  }
  if (typeof parsed !== 'object' || parsed === null) return [];
  const list = (parsed as { sentences?: unknown }).sentences;
  if (!Array.isArray(list)) return [];
  const cells = cellIndex(table);
  const out: NarrativeSentence[] = [];
  for (const raw of list) {
    if (out.length === MAX_NARRATIVE_SENTENCES) break;
    if (typeof raw !== 'object' || raw === null) continue;
    const { text, cites } = raw as { text?: unknown; cites?: unknown };
    if (typeof text !== 'string' || !Array.isArray(cites)) continue;
    const sentence = text.replace(/\s+/g, ' ').trim();
    if (sentence.length === 0 || sentence.length > MAX_SENTENCE) continue;
    if (cites.some((c) => typeof c !== 'string')) continue;
    const ids = [...new Set((cites as string[]).map((c) => c.trim()))];
    if (ids.length === 0) continue;
    const cited = ids.map((id) => cells.get(id));
    if (cited.some((c) => c === undefined || c.value === null)) continue;
    if (FORBIDDEN.some((re) => re.test(sentence))) continue;
    // Every number must come from a cited cell (a date's parts count: 2027-01-02 → 2027, 01, 02).
    // The horizon ("after 6 months") is in the prompt's header, so it may be quoted too.
    const allowed = new Set([String(table.stopAfterMonths)]);
    for (const v of cited.flatMap((c) => {
      const v = c?.value ?? '';
      return [v, ...numbersIn(v), ...numbersIn(v).map((n) => String(Number(n)))];
    }))
      allowed.add(v);
    const stripped = sentence.replace(/\b[A-D]\.[a-z]+\b/g, '');
    if (numbersIn(stripped).some((n) => !allowed.has(n) && !allowed.has(n.replace(',', '.'))))
      continue;
    out.push({ text: sentence, cites: ids });
  }
  return out;
}

/** One template sentence: an i18n key, its parameters and the cells it is built from. */
export interface TemplateSentence {
  readonly key:
    | 'crossroads.tplCloses'
    | 'crossroads.tplKeeps'
    | 'crossroads.tplDates'
    | 'crossroads.tplTravel'
    | 'crossroads.tplWatch';
  readonly letter: string;
  readonly params: Readonly<Record<string, number | string>>;
  readonly cites: readonly string[];
}

/** The deterministic paragraph, used when no device model is available or nothing survived. */
export function templateSentences(table: ComparisonTable): TemplateSentence[] {
  const out: TemplateSentence[] = [];
  for (const c of table.columns) {
    if (c.status !== 'OK') continue;
    const k = c.cells;
    const open = Number(k.open.value ?? 0);
    const closed = Number(k.closed.value ?? 0);
    const after = Number(k.after.value ?? 0);
    const dates = Number(k.dates.value ?? 0);
    if (c.kind === 'WATCH' && closed === 0)
      out.push({
        key: 'crossroads.tplWatch',
        letter: c.letter,
        params: { open, after, months: table.stopAfterMonths },
        cites: [k.open.id, k.after.id],
      });
    else
      out.push({
        key: 'crossroads.tplCloses',
        letter: c.letter,
        params: { closed, open },
        cites: [k.closed.id, k.open.id],
      });
    if (c.kind !== 'WATCH' || closed > 0)
      out.push({
        key: 'crossroads.tplKeeps',
        letter: c.letter,
        params: { after, months: table.stopAfterMonths },
        cites: [k.after.id],
      });
    if (dates > 0)
      out.push({
        key: 'crossroads.tplDates',
        letter: c.letter,
        params: { dates },
        cites: [k.dates.id],
      });
    if (k.travel.value !== null)
      out.push({
        key: 'crossroads.tplTravel',
        letter: c.letter,
        params: { minutes: Number(k.travel.value) },
        cites: [k.travel.id],
      });
  }
  return out;
}
