// Daily Pulse free text (GRAND-PRIZE §4.1). The patient's own words ("mouth sores, can't eat much,
// felt hot last night 38.4") are read ONLY_ON_DEVICE into graded PRO-CTCAE items. The quote check
// is the Pathology Lens's: every item must quote the patient's words verbatim, or it is dropped.
// A temperature is read by a deterministic rule first, never by the model; nothing here triages.
import {
  ATTRIBUTES,
  SYMPTOMS,
  cleanTemperature,
  fahrenheitToCelsius,
  type Attribute,
  type PulseItem,
  type SymptomId,
} from '../../domain';
import { squash, unfence } from '../notes/lens';

export const MAX_PULSE_TEXT = 600;

/** Which PRO-CTCAE attributes each symptom is rated on (as in triage-program-1). */
export const SYMPTOM_ATTRIBUTES: Readonly<Record<SymptomId, readonly Attribute[]>> = {
  mouth_sores: ['severity', 'interference'],
  decreased_appetite: ['severity', 'interference'],
  nausea: ['frequency', 'severity'],
  vomiting: ['frequency', 'severity'],
  diarrhea: ['frequency'],
  constipation: ['severity'],
  shortness_of_breath: ['severity', 'interference'],
  fatigue: ['severity', 'interference'],
  pain: ['frequency', 'severity', 'interference'],
  numbness_tingling: ['severity', 'interference'],
  chills: ['frequency', 'severity'],
};

/** Normalizes what the person typed (spaces, length) before it is read. */
export const cleanPulseText = (raw: string): string =>
  raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PULSE_TEXT);

export function pulseTextSchema(): object {
  return {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            symptom: { type: 'string', enum: [...SYMPTOMS] },
            attribute: { type: 'string', enum: [...ATTRIBUTES] },
            value: { type: 'integer', minimum: 1, maximum: 4 },
            quote: { type: 'string' },
          },
          required: ['symptom', 'attribute', 'value', 'quote'],
        },
      },
    },
    required: ['items'],
  };
}

/** The prompt for one diary entry. The entry is the only private input; it never leaves the device. */
export function pulseTextPrompt(text: string): string {
  const list = SYMPTOMS.map((s) => `${s}: rated on ${SYMPTOM_ATTRIBUTES[s].join(', ')}`).join('\n');
  return [
    'You read one short symptom diary entry from a person with cancer and grade the symptoms it names.',
    'Only grade a symptom the entry states. Do not guess and do not give advice.',
    'Copy the exact words that state each symptom into "quote".',
    'Scales (PRO-CTCAE): severity 1 mild, 2 moderate, 3 severe, 4 very severe.',
    'frequency 1 rarely, 2 occasionally, 3 frequently, 4 almost constantly.',
    'interference with usual or daily activities (eating counts): 1 a little bit, 2 somewhat, 3 quite a bit, 4 very much.',
    'Ignore temperatures and numbers; they are read separately.',
    '',
    'SYMPTOMS AND THEIR ATTRIBUTES',
    list,
    '',
    'ENTRY',
    text,
    '',
    'Return JSON: {"items":[{"symptom":"...","attribute":"...","value":1,"quote":"..."}]}. Return {"items":[]} if none.',
  ].join('\n');
}

export interface PulseReading {
  readonly items: readonly PulseItem[];
  /** Items the validator dropped (unknown symptom, wrong attribute, quote not in the entry). */
  readonly rejected: number;
}

/** Validates the model's reply against the entry. Nothing is trusted; nothing is saved here. */
export function validatePulseText(reply: string, text: string): PulseReading {
  let payload: unknown;
  try {
    payload = JSON.parse(unfence(reply));
  } catch {
    return { items: [], rejected: 0 };
  }
  const list = (payload as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return { items: [], rejected: 0 };
  const haystack = squash(text);
  const seen = new Set<string>();
  const items: PulseItem[] = [];
  let rejected = 0;
  for (const raw of list.slice(0, 20)) {
    const { symptom, attribute, value, quote } = (raw ?? {}) as Record<string, unknown>;
    const s = SYMPTOMS.find((x) => x === symptom);
    const a = s ? SYMPTOM_ATTRIBUTES[s].find((x) => x === attribute) : undefined;
    const q = typeof quote === 'string' ? quote.trim().slice(0, 200) : '';
    const v = typeof value === 'number' ? value : Number(value);
    if (
      !s ||
      !a ||
      !Number.isInteger(v) ||
      v < 1 ||
      v > 4 ||
      q.length < 2 ||
      !haystack.includes(squash(q))
    ) {
      rejected++;
      continue;
    }
    const key = `${s}:${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ symptom: s, attribute: a, value: v, quote: q });
  }
  return { items, rejected };
}

export interface TemperatureReading {
  readonly celsius: number;
  /** The words the temperature was read from. */
  readonly quote: string;
}

const TEMP = /(\d{2,3}(?:[.,]\d{1,2})?)\s*(°|º|degrees?|deg)?\s*([CF])?(?![\d])/gi;

/**
 * A body temperature written in the entry ("38.4", "101.2F", "38,4 °C"), read by a rule. Bare
 * numbers count only in the plausible range: 34–43 is Celsius, 93–109.4 is Fahrenheit. The highest
 * one wins. Null when there is none.
 */
export function readTemperature(text: string): TemperatureReading | null {
  let best: TemperatureReading | null = null;
  for (const m of text.matchAll(TEMP)) {
    const n = Number((m[1] ?? '').replace(',', '.'));
    const unit = (m[3] ?? '').toUpperCase();
    const c =
      unit === 'F' || (unit === '' && n >= 93 && n <= 109.4)
        ? cleanTemperature(fahrenheitToCelsius(n))
        : unit === 'C' || (n >= 34 && n <= 43)
          ? cleanTemperature(n)
          : null;
    if (c === null) continue;
    if (!best || c > best.celsius) best = { celsius: c, quote: m[0].trim() };
  }
  return best;
}
