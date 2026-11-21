// The pre-visit agenda (Visit Loop): one numbered line per item, with its urgency in words and an
// icon (never colour alone). Used by the Visits page and, inside the brief, by the clinician viewer,
// so it reads only preferences (no patient workspace).
import {
  usePreferences,
  type BriefAgendaItem,
  type MessageKey,
  type Translate,
} from '../../../application';
import { factLabel, tDynamic } from '../../lib/facts';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { Icon, type IconName } from '../Icon';

const URGENCY_ICON: Record<BriefAgendaItem['urgency'], IconName> = {
  3: 'alert',
  2: 'alert',
  1: 'ask',
  0: 'info',
};

/** Fills an item's message following the params convention in agendaContribution.ts. */
export function agendaText(
  t: Translate,
  language: Parameters<typeof formatNumber>[0],
  item: Pick<BriefAgendaItem, 'messageKey' | 'params'>,
): string | null {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(item.params)) {
    if (k === 'fact' && typeof v === 'string') p[k] = factLabel(t, v);
    else if (k === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))
      p[k] = formatDate(language, v, { day: 'numeric', month: 'long', year: 'numeric' });
    else if (typeof v === 'number') p[k] = formatNumber(language, v);
    else p[k] = v;
  }
  const n = item.params.settles ?? item.params.count;
  const key =
    typeof n === 'number' && pluralOf(language, n) === 'one'
      ? tDynamic(t, `${item.messageKey}One`, '') !== ''
        ? `${item.messageKey}One`
        : item.messageKey
      : item.messageKey;
  const out = t(key as MessageKey, p);
  // A key the catalog does not know (e.g. from an older or newer app) is not shown.
  return out === key ? null : out;
}

export function AgendaList({ items }: { items: readonly BriefAgendaItem[] }) {
  const { t, language } = usePreferences();
  return (
    <ol className="agenda-list">
      {items.flatMap((item) => {
        const text = agendaText(t, language, item);
        if (text === null) return [];
        return [
          <li key={item.id} className="agenda-item">
            <span className={`urgency-tag urgency-tag--${item.urgency}`}>
              <Icon name={URGENCY_ICON[item.urgency]} />
              {t(`visitLoop.urgency.${item.urgency}`)}
            </span>
            <span className="agenda-item__text">{text}</span>
          </li>,
        ];
      })}
    </ol>
  );
}
