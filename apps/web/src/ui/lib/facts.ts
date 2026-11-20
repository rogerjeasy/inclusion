// Display names for facts and values, in the active language. Fact IDs and enum values come from
// facts-onc-1; every name lives in the catalog (catalogs/enFacts.ts).
import { factDef, type Language, type MessageKey, type Translate } from '../../application';
import { formatDate, formatNumber } from './format';

/** Translates a key built at runtime; falls back to `fallback` when the catalog has no entry. */
export function tDynamic(t: Translate, key: string, fallback: string): string {
  const out = t(key as MessageKey);
  return out === key ? fallback : out;
}

/** Where a fact came from, as the care team reads it in the brief (third person, not "your"). */
export const briefSourceLabel = (t: Translate, source: string): string =>
  tDynamic(t, `briefDocuments.${source}`, tDynamic(t, `documents.${source}`, source));

export const factLabel = (t: Translate, id: string): string => tDynamic(t, `factLabels.${id}`, id);

export const factHelp = (t: Translate, id: string): string | null => {
  const k = `factHelp.${id}`;
  const out = t(k as MessageKey);
  return out === k ? null : out;
};

export const enumLabel = (t: Translate, value: string): string =>
  tDynamic(t, `values.${value}`, value.replace(/_/g, ' ').toLowerCase());

const UNIT_LABEL: Record<string, string> = {
  years: '',
  '%': '%',
  lines: '',
  '10^9/L': '×10⁹/L',
  'g/dL': 'g/dL',
  'mL/min': 'mL/min',
  'mL/min/1.73m2': 'mL/min/1.73m²',
  xULN: '× ULN',
};

export interface DisplayValue {
  readonly value: unknown;
  readonly qualifier?: string | undefined;
}

/** A fact's value as a person reads it: "Low (IHC 1+)", "2.1 ×10⁹/L", "14 March 2026". */
export function formatFactValue(
  t: Translate,
  language: Language,
  id: string,
  f: DisplayValue,
): string {
  const def = factDef(id);
  const v = f.value;
  let text: string;
  if (Array.isArray(v)) {
    text = v.length === 0 ? enumLabel(t, 'NONE') : v.map((m) => enumLabel(t, String(m))).join(', ');
  } else if (typeof v === 'boolean') {
    text = t(v ? 'values.yes' : 'values.no');
  } else if (typeof v === 'number') {
    const unit = def?.unit ? (UNIT_LABEL[def.unit] ?? def.unit) : '';
    text = `${formatNumber(language, v)}${unit ? (unit === '%' ? '%' : ` ${unit}`) : ''}`;
  } else if (typeof v === 'string' && def?.kind === 'date') {
    text = formatDate(language, v, { day: 'numeric', month: 'long', year: 'numeric' });
  } else {
    text = enumLabel(t, String(v));
  }
  return f.qualifier ? `${text} (${f.qualifier})` : text;
}
