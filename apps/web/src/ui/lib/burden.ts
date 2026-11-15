// Burden Profile values (TRI-04) in plain words. The compiler emits a closed vocabulary.
import type { MessageKey, Translate } from '../../application';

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

export function burdenValue(t: Translate, value: string): string {
  let m = /^EVERY_(\d+)_WEEKS$/.exec(value);
  if (m) return t('burden.everyWeeks', { n: m[1] as string });
  m = /^RATIO_(\d+)_(\d+)$/.exec(value);
  if (m) return t('burden.ratio', { a: m[1] as string, b: m[2] as string });
  m = /^(\d+)_MONTHS$/.exec(value);
  if (m) return t('burden.months', { n: m[1] as string });
  const key = `burden.${value}`;
  const out = t(key as MessageKey);
  return out === key ? value.replace(/_/g, ' ').toLowerCase() : out;
}
