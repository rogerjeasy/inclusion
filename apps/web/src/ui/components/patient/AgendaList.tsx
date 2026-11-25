// The pre-visit agenda (Visit Loop): one numbered line per item, with its urgency in words and an
// icon (never colour alone). Used by the Visits page and, inside the brief, by the clinician viewer,
// so it reads only preferences (no patient workspace).
import {
  usePreferences,
  type AgendaLine,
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

type Language = Parameters<typeof formatNumber>[0];

/** An item's params as the reader sees them (fact names, dates and numbers formatted). */
function shownParams(
  t: Translate,
  language: Language,
  item: Pick<BriefAgendaItem, 'params'>,
): Record<string, string> {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(item.params)) {
    if (k === 'fact' && typeof v === 'string') p[k] = factLabel(t, v);
    else if (k === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))
      p[k] = formatDate(language, v, { day: 'numeric', month: 'long', year: 'numeric' });
    else if (typeof v === 'number') p[k] = formatNumber(language, v);
    else p[k] = v;
  }
  return p;
}

/** Fills an item's message following the params convention in agendaContribution.ts. */
export function agendaText(
  t: Translate,
  language: Language,
  item: Pick<BriefAgendaItem, 'messageKey' | 'params'>,
): string | null {
  const p = shownParams(t, language, item);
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

/**
 * An item as one line for the on-device polisher: its text, and the shown values (fact names, trial
 * IDs, medicines, dates) a rewrite must keep word for word. Numbers are checked separately.
 */
export function agendaLine(
  t: Translate,
  language: Language,
  item: Pick<BriefAgendaItem, 'id' | 'messageKey' | 'params'>,
): AgendaLine | null {
  const text = agendaText(t, language, item);
  if (text === null) return null;
  const shown = shownParams(t, language, item);
  const keep = Object.entries(item.params)
    .filter(([, v]) => typeof v === 'string')
    .map(([k]) => shown[k] ?? '')
    .filter((v) => v !== '' && text.includes(v));
  return { id: item.id, text, keep };
}

export function AgendaList({
  items,
  polished,
}: {
  items: readonly BriefAgendaItem[];
  /** On-device rewrites by item ID (Visit Loop's optional polishing); the rest keep their wording. */
  polished?: Readonly<Record<string, string>> | undefined;
}) {
  const { t, language } = usePreferences();
  return (
    <ol className="agenda-list">
      {items.flatMap((item) => {
        const original = agendaText(t, language, item);
        if (original === null) return [];
        const text = polished?.[item.id] ?? original;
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
