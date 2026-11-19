// Burden Profile values (TRI-04) in plain words. The compiler emits a closed vocabulary.
import type { Language, MessageKey, Translate } from '../../application';
import { pluralOf } from './format';

export const BURDEN_ITEMS = [
  'VISIT_FREQUENCY',
  'NEW_BIOPSY',
  'PLACEBO',
  'RANDOMIZED',
  'DURATION',
  'TRAVEL_SUPPORT',
  'OVERNIGHT_STAY',
  'INFUSIONS',
] as const;

export function burdenValue(t: Translate, language: Language, value: string): string {
  let m = /^EVERY_(\d+)_WEEKS$/.exec(value);
  if (m) {
    const n = m[1] as string;
    return t(
      pluralOf(language, Number(n)) === 'one' ? 'burden.everyWeeksOne' : 'burden.everyWeeksOther',
      { n },
    );
  }
  m = /^RATIO_(\d+)_(\d+)$/.exec(value);
  if (m) return t('burden.ratio', { a: m[1] as string, b: m[2] as string });
  m = /^(\d+)_MONTHS$/.exec(value);
  if (m) {
    const n = m[1] as string;
    return t(pluralOf(language, Number(n)) === 'one' ? 'burden.monthsOne' : 'burden.monthsOther', {
      n,
    });
  }
  const key = `burden.${value}`;
  const out = t(key as MessageKey);
  return out === key ? value.replace(/_/g, ' ').toLowerCase() : out;
}
