// Results Before the Call (RBC-05): a photo of a paper report, read ONLY_ON_DEVICE (Report Snap,
// extended). The model copies what is printed; this module turns its copy into ordinary FHIR
// resources, so a photographed CBC goes through exactly the same LOINC mapping, diff and trend code
// as a portal result. Sentences must be found in the words the device's own text detector saw on
// the photo, or they are dropped; numbers must be printed there too when the detector ran.
import type { FhirResource, Observation } from 'fhir/r4';
import { publicTest } from '../../domain';
import { squash, unfence } from '../notes/lens';
import { quoteChecked } from './narrative';

/** English names as printed on lab reports → public test id. First match wins (order matters). */
export const PRINTED_NAMES: readonly (readonly [RegExp, string])[] = [
  [/absolute neutrophil|\bANC\b|neutrophils?,? (?:abs|absolute)/i, 'anc'],
  [/platelet|\bPLT\b/i, 'platelets'],
  [/ha?emoglobin|\bHGB\b|\bHb\b/i, 'hemoglobin'],
  [/white blood cell|\bWBC\b|leukocyte/i, 'wbc'],
  [/creatinine clearance|\bCrCl\b/i, 'creatinine_clearance'],
  [/\beGFR\b|glomerular filtration/i, 'egfr_kidney'],
  [/creatinine/i, 'creatinine'],
  [/bilirubin/i, 'bilirubin'],
  [/\bAST\b|aspartate/i, 'ast'],
  [/\bALT\b|alanine/i, 'alt'],
  [/ejection fraction|\bLVEF\b/i, 'lvef'],
  [/\bCEA\b|carcinoembryonic/i, 'cea'],
  [/\bCA ?15-3\b/i, 'ca153'],
  [/\bCA ?27[.-]29\b/i, 'ca2729'],
];

export const testForPrintedName = (name: string): string | undefined =>
  PRINTED_NAMES.find(([re]) => re.test(name))?.[1];

export interface PhotoReading {
  /** Lab values and (when its sentences checked out) the report, as FHIR resources. */
  readonly resources: readonly FhirResource[];
  readonly labs: number;
  readonly sentences: number;
  /** Values or sentences dropped: not in the public table, or not found on the photo. */
  readonly dropped: number;
}

const num = (x: unknown): number | undefined => {
  const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x.replace(/,/g, '')) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates the device model's copy of a photographed report. `words` is the text the device's text
 * detector found on the photo, or null when this device has none. `today` dates an undated page.
 */
export function validatePhoto(
  reply: string,
  words: string | null,
  today: string,
  id: string,
): PhotoReading {
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(unfence(reply)) as Record<string, unknown>;
  } catch {
    return { resources: [], labs: 0, sentences: 0, dropped: 0 };
  }
  if (typeof p !== 'object' || p === null)
    return { resources: [], labs: 0, sentences: 0, dropped: 0 };
  const date = typeof p.date === 'string' && ISO.test(p.date) && p.date <= today ? p.date : today;
  const title = typeof p.title === 'string' ? p.title.trim().slice(0, 120) : '';
  const hay = words === null ? null : squash(words);
  const resources: FhirResource[] = [];
  let dropped = 0;
  const labs = Array.isArray(p.labs) ? p.labs.slice(0, 30) : [];
  labs.forEach((raw, i) => {
    const l = (raw ?? {}) as Record<string, unknown>;
    const name = typeof l.name === 'string' ? l.name : '';
    const code = testForPrintedName(name);
    const value = num(l.value);
    const test = code ? publicTest(code) : undefined;
    // With the photo's words at hand, the number must be printed on it.
    const printed = hay === null || (value !== undefined && hay.includes(String(value)));
    if (!test || value === undefined || !printed) {
      dropped++;
      return;
    }
    const unit = typeof l.unit === 'string' ? l.unit.slice(0, 20) : '';
    const low = num(l.low);
    const high = num(l.high);
    const obs: Observation = {
      resourceType: 'Observation',
      id: `${id}-lab-${i + 1}`,
      status: 'final',
      code: {
        coding: [{ system: 'http://loinc.org', code: test.loinc[0] ?? '', display: name }],
        text: name,
      },
      effectiveDateTime: date,
      valueQuantity: { value, unit },
      ...((low !== undefined || high !== undefined) && {
        referenceRange: [
          {
            ...(low !== undefined && { low: { value: low, unit } }),
            ...(high !== undefined && { high: { value: high, unit } }),
          },
        ],
      }),
    };
    resources.push(obs);
  });
  const list = (x: unknown) =>
    Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').slice(0, 12) : [];
  const imp = quoteChecked(list(p.impression), words);
  const comp = quoteChecked(list(p.comparison), words);
  dropped += imp.dropped + comp.dropped;
  const kept = imp.kept.length + comp.kept.length;
  if (kept > 0) {
    // Only the checked sentences are kept as the report's text, under its own headers.
    const text = [
      ...(comp.kept.length > 0 ? [`COMPARISON: ${comp.kept.join(' ')}`] : []),
      ...(imp.kept.length > 0 ? [`IMPRESSION: ${imp.kept.join(' ')}`] : []),
    ].join('\n');
    resources.push({
      resourceType: 'DocumentReference',
      id: `${id}-report`,
      status: 'current',
      type: { text: title || 'Imaging report' },
      date: `${date}T12:00:00Z`,
      content: [{ attachment: { contentType: 'text/plain', data: toBase64(text) } }],
    });
  }
  return { resources, labs: resources.length - (kept > 0 ? 1 : 0), sentences: kept, dropped };
}

function toBase64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}
