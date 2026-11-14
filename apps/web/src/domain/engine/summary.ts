// The de-identified facts summary (architecture §5.3): the only patient-derived input the judge
// ever sees. One line per facts-onc-1 fact in fixed order, `F{n} {name}={value}`, with an
// optional qualifier from a closed list. No names, identifiers, free text, calendar dates,
// ZIP, radius, facility names or trial IDs: dates become whole months since the date.
import type { DeidentifiedSummary, SummaryLine } from '../dataClasses';
import { FACTS } from './catalog';
import { wholeMonthsBetween } from './dates';
import { resolveFact } from './facts';
import { requireDate } from './screen';
import type { FactInput, Facts } from './types';

export const UNKNOWN_VALUE = 'UNKNOWN';
/** Target for any realistic patient (§5.3), by the conservative estimate below. */
export const SUMMARY_TOKEN_BUDGET = 600;
/**
 * Hard ceiling for the theoretical maximum (every fact known, every list full). With 5
 * questions the prompt then stays near 1,300 tokens, far under the smallest on-device context
 * (about 4,000 tokens on Android and iOS).
 */
export const SUMMARY_TOKEN_CEILING = 800;

/** Decimal with at most 4 fractional digits, trailing zeros removed; identical on every platform. */
export function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  const fixed = n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return fixed === '-0' ? '0' : fixed;
}

/** Conservative token estimate: about 3 bytes per token for identifier-heavy text. */
export function estimateTokens(text: string): number {
  return Math.ceil(new TextEncoder().encode(text).length / 3);
}

function qualifierOf(input: FactInput | undefined, allowed: readonly string[]): string | null {
  const q = input?.qualifier;
  return typeof q === 'string' && allowed.includes(q) ? q : null;
}

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;

/**
 * Builds the summary from confirmed facts. The returned value is the only way to obtain a
 * `DeidentifiedSummary`; the text is byte-for-byte what the privacy preview shows (PRV-02).
 */
export function summarize(facts: Facts, nowIso: string): DeidentifiedSummary {
  const now = requireDate(nowIso);
  const lines: SummaryLine[] = [];
  for (const def of FACTS.values()) {
    const label = `F${def.n}`;
    const name = def.deidName ?? def.id;
    const input = Object.hasOwn(facts, def.id) ? facts[def.id] : undefined;
    const r = resolveFact(facts, def.id, now);
    let value: string | null = null;
    const notes: string[] = [];

    if (r.state === 'SCALAR') {
      value =
        typeof r.value === 'boolean'
          ? r.value
            ? 'YES'
            : 'NO'
          : typeof r.value === 'number'
            ? formatNumber(r.value)
            : r.value;
      const q = qualifierOf(input, def.qualifiers);
      if (q) notes.push(q);
      if (def.maxAgeMonths !== null && input?.observedAt) {
        const observed = requireDate(input.observedAt);
        const age = wholeMonthsBetween(observed, now);
        if (age >= 1) notes.push(`${plural(age, 'month')} old`);
      }
    } else if (r.state === 'DATE') {
      const months = wholeMonthsBetween(r.date, now);
      value = months >= 0 ? String(months) : null;
    } else if (r.state === 'SET') {
      if (r.members.length > 0) {
        value = r.members.join(',');
        if (!r.complete) notes.push('incomplete list');
      } else if (r.complete) {
        value = 'NONE';
      }
    }

    const shown = value ?? UNKNOWN_VALUE;
    const suffix = value !== null && notes.length > 0 ? ` (${notes.join('; ')})` : '';
    lines.push({
      label,
      factId: def.id,
      unknown: value === null,
      text: `${label} ${name}=${shown}${suffix}`,
    });
  }
  return { text: lines.map((l) => l.text).join('\n'), lines } as unknown as DeidentifiedSummary;
}
