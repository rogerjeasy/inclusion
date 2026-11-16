// Pathology Lens, model half (REC-07) and Report Snap (REC-08). The on-device model reads one report
// and proposes facts from a closed list, each with a quote. Nothing it says is trusted: the value
// must be in the fact's domain, and for text the quote must be a verbatim substring of the report,
// or the fact is dropped. The rules (patterns.ts) run first; the model only adds what they missed.
// Both run ONLY_ON_DEVICE whatever the Privacy Dial says.
import { factDef } from '../../domain';
import type { Candidate, FactSource } from '../facts';
import type { NoteDoc } from './patterns';

/** Facts the lens may propose: the ones that live in free-text reports. */
export const LENS_FACTS = [
  'histology',
  'stage',
  'er_status',
  'pr_status',
  'her2_status',
  'germline_brca',
  'pik3ca_status',
  'esr1_status',
  'egfr_status',
  'alk_status',
  'ros1_status',
  'kras_g12c_status',
  'braf_v600e_status',
  'met_exon14_status',
  'ret_status',
  'ntrk_status',
  'erbb2_status',
  'pdl1_tps_percent',
  'brain_mets_status',
  'ecog',
  'lvef_percent',
] as const;

const MAX_REPORT_CHARS = 6000;

export function lensSchema(): object {
  return {
    type: 'object',
    properties: {
      facts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', enum: [...LENS_FACTS] },
            value: { type: ['string', 'number'] },
            quote: { type: 'string' },
          },
          required: ['id', 'value', 'quote'],
        },
      },
    },
    required: ['facts'],
  };
}

function allowedValues(): string {
  return LENS_FACTS.map((id) => {
    const d = factDef(id);
    if (!d) return id;
    if (d.kind === 'enum') return `${id}: one of ${d.domain.join(', ')}`;
    return `${id}: a number${d.unit ? ` in ${d.unit}` : ''}`;
  }).join('\n');
}

/** The prompt for one report. The report text is the only private input. */
export function lensPrompt(text: string): string {
  return [
    'You read one medical report and copy facts from it. Do not guess.',
    'Only report a fact if the report states it. Copy the exact words that state it into "quote".',
    'HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE.',
    'ER: under 1% is NEGATIVE, 1 to 10% is LOW, over 10% is POSITIVE.',
    '',
    'ALLOWED FACTS AND VALUES',
    allowedValues(),
    '',
    'REPORT',
    text.slice(0, MAX_REPORT_CHARS),
    '',
    'Return JSON: {"facts":[{"id":"...","value":"...","quote":"..."}]}. Return {"facts":[]} if none.',
  ].join('\n');
}

export function photoPrompt(): string {
  return [
    'This is a photo of one page of a medical report. Copy facts that the page states. Do not guess.',
    'For each fact copy the exact words from the page into "quote".',
    'HER2: IHC 0 is NEGATIVE, IHC 1+ is LOW, IHC 2+ with negative ISH is LOW, IHC 3+ or positive ISH is POSITIVE.',
    '',
    'ALLOWED FACTS AND VALUES',
    allowedValues(),
    '',
    'Return JSON: {"facts":[{"id":"...","value":"...","quote":"..."}]}. Return {"facts":[]} if none.',
  ].join('\n');
}

export const squash = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

export function unfence(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  return m ? (m[1] ?? '').trim() : t;
}

/** A model's value for one fact, coerced into the fact's domain and bounds, or null. */
export function coerce(id: string, value: unknown): string | number | null {
  const d = factDef(id);
  if (!d) return null;
  if (d.kind === 'enum') {
    const v =
      typeof value === 'string'
        ? value
            .trim()
            .toUpperCase()
            .replace(/[\s-]+/g, '_')
        : '';
    return d.domain.includes(v) ? v : null;
  }
  if (d.kind === 'integer' || d.kind === 'number') {
    const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n)) return null;
    if (d.kind === 'integer' && !Number.isInteger(n)) return null;
    if ((d.minimum !== null && n < d.minimum) || (d.maximum !== null && n > d.maximum)) return null;
    return n;
  }
  return null;
}

export interface LensResult {
  readonly candidates: Candidate[];
  /** Proposals the validator dropped (bad value, quote not in the report). */
  readonly rejected: number;
}

/**
 * Validates the model's reply. For text, a quote must appear in the report (whitespace and case
 * aside); for a photo there is no text to check, so every value still needs the patient's
 * confirmation, as everything does.
 */
export function validateLens(
  reply: string,
  doc: Pick<NoteDoc, 'document' | 'title' | 'date' | 'ref'> & { readonly text?: string },
  method: 'DEVICE_MODEL' = 'DEVICE_MODEL',
): LensResult {
  let payload: unknown;
  try {
    payload = JSON.parse(unfence(reply));
  } catch {
    return { candidates: [], rejected: 0 };
  }
  const list = (payload as { facts?: unknown })?.facts;
  if (!Array.isArray(list)) return { candidates: [], rejected: 0 };
  const haystack = doc.text !== undefined ? squash(doc.text) : null;
  const out: Candidate[] = [];
  let rejected = 0;
  for (const item of list.slice(0, 40)) {
    const { id, value, quote } = (item ?? {}) as Record<string, unknown>;
    if (
      typeof id !== 'string' ||
      !(LENS_FACTS as readonly string[]).includes(id) ||
      typeof quote !== 'string'
    ) {
      rejected++;
      continue;
    }
    const v = coerce(id, value);
    const q = quote.trim().slice(0, 300);
    if (v === null || q === '' || (haystack !== null && !haystack.includes(squash(q)))) {
      rejected++;
      continue;
    }
    const source: FactSource = {
      document: doc.document,
      quote: q,
      ...(doc.title !== undefined && { title: doc.title }),
      ...(doc.date !== undefined && { date: doc.date }),
      ...(doc.ref !== undefined && { ref: doc.ref }),
    };
    out.push({
      id,
      value: v,
      method,
      source,
      ...(doc.date !== undefined &&
        (id === 'ecog' || id === 'lvef_percent') && { observedAt: doc.date }),
    });
  }
  return { candidates: out, rejected };
}

/** Facts the rules already found in this report: the model's copy of them is redundant. */
export function newOnly(rules: readonly Candidate[], model: readonly Candidate[]): Candidate[] {
  const seen = new Set(rules.map((c) => c.id));
  return model.filter((c) => !seen.has(c.id));
}
