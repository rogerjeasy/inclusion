// After-Visit Summary reader (Visit Loop, GRAND-PRIZE-STRATEGY §4 ★3). A photo of the printed
// summary, or the patient's own notes, is read ON THE DEVICE ONLY, in three fact groups:
//   1. answers to the open unknowns ("Echo 2026-10: LVEF 58%"),
//   2. new or planned medicines, mapped to drug classes with the bundled RxNorm table,
//   3. planned procedures and the next visit date.
// The rules run first and the model only adds what they missed. Every value carries a verbatim
// quote that is checked against the text (for a photo: against the words the device's own text
// detector found, when it has one). Nothing is saved until the patient confirms each item.
import { factDef, type IsoDate } from '../domain';
import { findDrug, primaryClass, type DrugEntry } from './drugs';
import type { Candidate, FactSource } from './facts';
import { coerce, LENS_FACTS, squash, unfence } from './notes/lens';
import { readNote } from './notes/patterns';

export type MedStatus = 'PLANNED' | 'NEW' | 'CURRENT' | 'STOPPED';

export const PROCEDURE_KINDS = [
  'ECHO',
  'CT',
  'MRI',
  'PET',
  'BONE_SCAN',
  'BIOPSY',
  'SURGERY',
  'RADIATION',
  'BLOOD_TEST',
  'OTHER',
] as const;
export type ProcedureKind = (typeof PROCEDURE_KINDS)[number];

export interface AvsAnswer {
  readonly candidate: Candidate;
  /** The fact is one of the open unknowns the agenda asked about. */
  readonly open: boolean;
  /** The quote was found in the text (false only for a photo without a text detector). */
  readonly checked: boolean;
}

export interface AvsMedication {
  /** RxNorm ingredient name. */
  readonly drug: string;
  readonly therapyClass: string;
  readonly status: MedStatus;
  readonly quote: string;
  readonly fromModel: boolean;
  readonly checked: boolean;
  /** A start date the summary gives, if any. */
  readonly startOn?: IsoDate;
}

export interface AvsProcedure {
  readonly kind: ProcedureKind;
  readonly quote: string;
  readonly fromModel: boolean;
  readonly checked: boolean;
}

export interface AvsNextVisit {
  readonly date: IsoDate;
  readonly quote: string;
  readonly fromModel: boolean;
  readonly checked: boolean;
}

export interface AvsReading {
  readonly answers: readonly AvsAnswer[];
  readonly medications: readonly AvsMedication[];
  readonly procedures: readonly AvsProcedure[];
  readonly nextVisit: AvsNextVisit | null;
}

export const EMPTY_READING: AvsReading = {
  answers: [],
  medications: [],
  procedures: [],
  nextVisit: null,
};

export interface AvsDoc {
  /** The summary's text, or the text the device's detector found on the photo (null: none). */
  readonly text: string | null;
  readonly document: 'CLINICAL_NOTE' | 'REPORT_PHOTO';
  readonly title: string;
  /** The visit's date. */
  readonly date: IsoDate;
}

export const MAX_AVS_CHARS = 8000;

export const isReadingEmpty = (r: AvsReading): boolean =>
  r.answers.length === 0 &&
  r.medications.length === 0 &&
  r.procedures.length === 0 &&
  r.nextVisit === null;

const isIsoDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** "2026-10-28", "2026-10" (→ the 1st) or "12/3/2026" (US order) → an ISO date, or null. */
export function parseLooseDate(s: string): IsoDate | null {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  if (m) return isIsoDate(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(s);
  if (m) {
    const iso = `${m[3]}-${(m[1] ?? '').padStart(2, '0')}-${(m[2] ?? '').padStart(2, '0')}`;
    return isIsoDate(iso) ? iso : null;
  }
  m = /\b(\d{4})-(\d{2})\b/.exec(s);
  if (m) return isIsoDate(`${m[1]}-${m[2]}-01`) ? `${m[1]}-${m[2]}-01` : null;
  return null;
}

/** Clauses with their exact text: lines, split at ";" and at a sentence end. */
function clauses(text: string): string[] {
  return text
    .split(/\n|;|\.(?=\s|$)/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

const STOP_WORDS = /\b(?:stop|stopped|stopping|discontinue[sd]?|discontinuing|hold|held)\b/i;
const NEW_WORDS = /\b(?:started|began|initiated|prescribed)\b/i;
const PLAN_WORDS =
  /\b(?:plan|planned|planning|start|starting|will start|to start|begin|beginning|initiate|switch(?:ing)? to|recommend(?:ed)?)\b/i;

export function medStatus(clause: string): MedStatus {
  if (STOP_WORDS.test(clause)) return 'STOPPED';
  if (NEW_WORDS.test(clause)) return 'NEW';
  if (PLAN_WORDS.test(clause)) return 'PLANNED';
  return 'CURRENT';
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The drug's names (ingredient and aliases) that the clause contains as whole words. */
const namesIn = (d: DrugEntry, clause: string): string[] =>
  [d.name, ...d.aliases].filter((n) =>
    new RegExp(`(^|[^a-z0-9])${escape(n)}([^a-z0-9]|$)`).test(clause.toLowerCase()),
  );

/** Every drug a clause names (up to three), longest names first. */
function drugsIn(clause: string): DrugEntry[] {
  const out: DrugEntry[] = [];
  let rest = clause.toLowerCase();
  for (let i = 0; i < 3; i++) {
    const d = findDrug(rest);
    if (!d || out.includes(d)) break;
    out.push(d);
    for (const n of namesIn(d, rest)) rest = rest.split(n).join(' ');
  }
  return out;
}

const PROCEDURE_PATTERNS: readonly [ProcedureKind, RegExp][] = [
  ['ECHO', /\b(?:echo(?:cardiogram)?|MUGA)\b/i],
  ['PET', /\bPET\b/],
  ['BONE_SCAN', /\bbone scan\b/i],
  ['MRI', /\bMRI\b/],
  ['CT', /\bCT\b|\bCAT scan\b/],
  ['BIOPSY', /\bbiops(?:y|ies)\b/i],
  ['SURGERY', /\b(?:surgery|resection|mastectomy|lumpectomy|port placement)\b/i],
  ['RADIATION', /\b(?:radiation|radiotherapy|SBRT|SRS)\b/i],
  ['BLOOD_TEST', /\b(?:blood (?:test|work|draw)|labs|CBC)\b/i],
];
const PROC_PLAN =
  /\b(?:plan(?:ned)?|schedul\w*|order(?:ed)?|repeat|due|will|book\w*|refer\w*|before)\b/i;
const NEXT_VISIT =
  /\b(?:next (?:visit|appointment)|follow[- ]?up|return (?:visit|to clinic)|see you)\b/i;

/** The rules' reading of one summary (deterministic; conformance: records/expected). */
export function readAvsRules(
  doc: Required<Pick<AvsDoc, 'document' | 'title' | 'date'>> & { readonly text: string },
  openFacts: readonly string[],
): AvsReading {
  const text = doc.text.slice(0, MAX_AVS_CHARS);
  const lines = text.split('\n');
  // 1. answers: the note rules (Pathology Lens patterns), each dated by its own line if it has one.
  const answers: AvsAnswer[] = readNote({
    text,
    document: doc.document,
    title: doc.title,
    date: doc.date,
  }).map((c) => {
    const line = lines.find((l) => c.source.quote !== undefined && l.includes(c.source.quote));
    const dated = line ? parseLooseDate(line.replace(c.source.quote ?? '', '')) : null;
    const candidate: Candidate =
      dated && factDef(c.id)?.maxAgeMonths !== null && dated <= doc.date
        ? { ...c, observedAt: dated }
        : c;
    return { candidate, open: openFacts.includes(c.id), checked: true };
  });
  // 2. medicines, 3. procedures and the next visit.
  const medications: AvsMedication[] = [];
  const procedures: AvsProcedure[] = [];
  let nextVisit: AvsNextVisit | null = null;
  for (const clause of clauses(text)) {
    for (const d of drugsIn(clause)) {
      if (medications.some((m) => m.drug === d.name)) continue;
      const startOn = parseLooseDate(clause);
      medications.push({
        drug: d.name,
        therapyClass: primaryClass(d),
        status: medStatus(clause),
        quote: clause,
        fromModel: false,
        checked: true,
        ...(startOn !== null && startOn >= doc.date && { startOn }),
      });
    }
    if (nextVisit === null && NEXT_VISIT.test(clause)) {
      const date = parseLooseDate(clause);
      if (date !== null && date >= doc.date)
        nextVisit = { date, quote: clause, fromModel: false, checked: true };
      continue;
    }
    if (PROC_PLAN.test(clause) && drugsIn(clause).length === 0) {
      const kind = PROCEDURE_PATTERNS.find(([, re]) => re.test(clause))?.[0];
      if (kind && !procedures.some((p) => p.quote === clause))
        procedures.push({ kind, quote: clause, fromModel: false, checked: true });
    }
  }
  return { answers: sortAnswers(answers), medications, procedures, nextVisit };
}

const sortAnswers = (a: readonly AvsAnswer[]): AvsAnswer[] =>
  [...a].sort(
    (x, y) =>
      Number(y.open) - Number(x.open) ||
      (factDef(x.candidate.id)?.n ?? 0) - (factDef(y.candidate.id)?.n ?? 0),
  );

// ---------- the on-device model ----------

/** Facts the model may answer: the open unknowns it can state as a value, then the Lens facts. */
export function answerableFacts(openFacts: readonly string[]): string[] {
  const ok = (id: string) => {
    const k = factDef(id)?.kind;
    return k === 'enum' || k === 'number' || k === 'integer';
  };
  return [...new Set([...openFacts.filter(ok), ...LENS_FACTS])];
}

export function avsSchema(facts: readonly string[]): object {
  const quoted = (props: Record<string, object>, required: string[]) => ({
    type: 'array',
    items: { type: 'object', properties: { ...props, quote: { type: 'string' } }, required },
  });
  return {
    type: 'object',
    properties: {
      answers: quoted(
        { id: { type: 'string', enum: [...facts] }, value: { type: ['string', 'number'] } },
        ['id', 'value', 'quote'],
      ),
      medications: quoted(
        {
          name: { type: 'string' },
          status: { type: 'string', enum: ['PLANNED', 'NEW', 'CURRENT', 'STOPPED'] },
        },
        ['name', 'status', 'quote'],
      ),
      procedures: quoted({ kind: { type: 'string', enum: [...PROCEDURE_KINDS] } }, [
        'kind',
        'quote',
      ]),
      nextVisit: {
        type: 'object',
        properties: { date: { type: 'string' }, quote: { type: 'string' } },
        required: ['date', 'quote'],
      },
    },
    required: ['answers', 'medications', 'procedures'],
  };
}

function allowed(facts: readonly string[]): string {
  return facts
    .map((id) => {
      const d = factDef(id);
      if (!d) return id;
      if (d.kind === 'enum') return `${id}: one of ${d.domain.join(', ')}`;
      return `${id}: a number${d.unit ? ` in ${d.unit}` : ''}`;
    })
    .join('\n');
}

/** The prompt. The summary's text (or the photo) is the only private input. */
export function avsPrompt(openFacts: readonly string[], text: string | null): string {
  const facts = answerableFacts(openFacts);
  return [
    text === null
      ? 'This is a photo of an After-Visit Summary from a cancer clinic. Copy what it states. Do not guess.'
      : 'You read an After-Visit Summary from a cancer clinic. Copy what it states. Do not guess.',
    'For every item copy the exact words that state it into "quote".',
    '"answers": test results or facts it states, only from the list below.',
    '"medications": every medicine it names, with status PLANNED (to start), NEW (started today), CURRENT or STOPPED.',
    `"procedures": tests or procedures it plans, kind one of ${PROCEDURE_KINDS.join(', ')}.`,
    '"nextVisit": the next visit date as YYYY-MM-DD, only if it states one.',
    '',
    'ALLOWED FACTS AND VALUES',
    allowed(facts),
    ...(text === null ? [] : ['', 'SUMMARY', text.slice(0, MAX_AVS_CHARS)]),
    '',
    'Return JSON: {"answers":[],"medications":[],"procedures":[]}.',
  ].join('\n');
}

const list = (x: unknown): readonly unknown[] => (Array.isArray(x) ? x.slice(0, 40) : []);

/**
 * Validates the model's reply: closed lists and fact domains, a medicine the RxNorm table knows and
 * that its quote names, and a verbatim quote (when there is text to check it against).
 */
export function validateAvs(reply: string, doc: AvsDoc, openFacts: readonly string[]): AvsReading {
  let payload: Record<string, unknown>;
  try {
    const p: unknown = JSON.parse(unfence(reply));
    if (typeof p !== 'object' || p === null) return EMPTY_READING;
    payload = p as Record<string, unknown>;
  } catch {
    return EMPTY_READING;
  }
  const hay = doc.text !== null ? squash(doc.text) : null;
  const facts = answerableFacts(openFacts);
  const quoteOf = (q: unknown): string | null => {
    if (typeof q !== 'string') return null;
    const t = q.trim().slice(0, 300);
    if (t === '') return null;
    return hay === null || hay.includes(squash(t)) ? t : null;
  };
  const checked = hay !== null;
  const answers: AvsAnswer[] = [];
  for (const item of list(payload.answers)) {
    const { id, value, quote } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !facts.includes(id)) continue;
    const v = coerce(id, value);
    const q = quoteOf(quote);
    if (v === null || q === null) continue;
    // A number must be written in its own quote: the value is grounded in the summary's words.
    if (
      typeof v === 'number' &&
      !new RegExp(`(^|[^\\d.])${String(v).replace('.', '\\.')}([^\\d]|$)`).test(q)
    )
      continue;
    const source: FactSource = {
      document: doc.document,
      title: doc.title,
      date: doc.date,
      quote: q,
    };
    const dated = parseLooseDate(q.replace(String(v), ''));
    const observedAt =
      factDef(id)?.maxAgeMonths !== null
        ? dated !== null && dated <= doc.date
          ? dated
          : doc.date
        : undefined;
    answers.push({
      candidate: {
        id,
        value: v,
        method: 'DEVICE_MODEL',
        source,
        ...(observedAt !== undefined && { observedAt }),
      },
      open: openFacts.includes(id),
      checked,
    });
  }
  const medications: AvsMedication[] = [];
  for (const item of list(payload.medications)) {
    const { name, status, quote } = (item ?? {}) as Record<string, unknown>;
    const q = quoteOf(quote);
    if (typeof name !== 'string' || q === null) continue;
    const d = findDrug(name);
    // The quote itself must name the same medicine: the class is grounded in the summary's words.
    if (!d || findDrug(q) !== d) continue;
    const st: MedStatus =
      status === 'PLANNED' || status === 'NEW' || status === 'CURRENT' || status === 'STOPPED'
        ? status
        : medStatus(q);
    const startOn = parseLooseDate(q);
    medications.push({
      drug: d.name,
      therapyClass: primaryClass(d),
      status: st,
      quote: q,
      fromModel: true,
      checked,
      ...(startOn !== null && startOn >= doc.date && { startOn }),
    });
  }
  const procedures: AvsProcedure[] = [];
  for (const item of list(payload.procedures)) {
    const { kind, quote } = (item ?? {}) as Record<string, unknown>;
    const q = quoteOf(quote);
    if (q === null || !(PROCEDURE_KINDS as readonly unknown[]).includes(kind)) continue;
    procedures.push({ kind: kind as ProcedureKind, quote: q, fromModel: true, checked });
  }
  let nextVisit: AvsNextVisit | null = null;
  const nv = payload.nextVisit as Record<string, unknown> | undefined;
  if (nv && typeof nv.date === 'string' && isIsoDate(nv.date) && nv.date >= doc.date) {
    const q = quoteOf(nv.quote);
    if (q !== null) nextVisit = { date: nv.date, quote: q, fromModel: true, checked };
  }
  return { answers: sortAnswers(answers), medications, procedures, nextVisit };
}

/** The rules' reading, plus whatever the model found that the rules did not. */
export function mergeReadings(rules: AvsReading, model: AvsReading): AvsReading {
  const facts = new Set(rules.answers.map((a) => a.candidate.id));
  const drugs = new Set(rules.medications.map((m) => m.drug));
  const kinds = new Set(rules.procedures.map((p) => p.kind));
  return {
    answers: sortAnswers([
      ...rules.answers,
      ...model.answers.filter((a) => !facts.has(a.candidate.id)),
    ]),
    medications: [...rules.medications, ...model.medications.filter((m) => !drugs.has(m.drug))],
    procedures: [...rules.procedures, ...model.procedures.filter((p) => !kinds.has(p.kind))],
    nextVisit: rules.nextVisit ?? model.nextVisit,
  };
}
