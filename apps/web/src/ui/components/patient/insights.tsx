// One Fact Away (MAT-06), Eligibility Calendar (MAT-07) and Near misses (MAT-09) as lists.
import { Link } from 'react-router-dom';
import {
  usePatient,
  usePreferences,
  type CalendarEntry,
  type FactImpact,
  type NearMiss,
} from '../../../application';
import { factHelp, factLabel } from '../../lib/facts';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { trialPath } from '../../routing/paths';
import { Icon } from '../Icon';
import { ReminderToggle } from './Reminders';

export function ImpactList({ impacts }: { impacts: readonly FactImpact[] }) {
  const { t, language } = usePreferences();
  return (
    <ol className="impact-list">
      {impacts.map((i, idx) => {
        const help = factHelp(t, i.fact);
        return (
          <li key={i.fact} className="impact card">
            <span className="impact__rank" aria-hidden="true">
              {idx + 1}
            </span>
            <div className="stack stack--sm">
              <p>
                <strong>{factLabel(t, i.fact)}</strong>{' '}
                {t(
                  pluralOf(language, i.settles) === 'one'
                    ? 'impact.settlesOne'
                    : 'impact.settlesOther',
                  {
                    count: formatNumber(language, i.settles),
                  },
                )}
              </p>
              {help && <p className="muted fine-print">{help}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function CalendarList({ entries }: { entries: readonly CalendarEntry[] }) {
  const { t, language } = usePreferences();
  const { programsById } = usePatient();
  return (
    <ul className="stack stack--sm">
      {entries.map((c) => (
        <li key={c.nctId} className="calendar-row card">
          <div className="calendar-chip" aria-hidden="true">
            <span className="calendar-chip__month">
              {formatDate(language, c.date, { month: 'short' })}
            </span>
            <span className="calendar-chip__day">
              {formatDate(language, c.date, { day: 'numeric' })}
            </span>
          </div>
          <div className="stack stack--sm">
            <p>
              <strong>
                {t('calendar.entry', {
                  date: formatDate(language, c.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }),
                })}
              </strong>
            </p>
            <Link to={trialPath(c.nctId)}>{programsById.get(c.nctId)?.title ?? c.nctId}</Link>
            <p className="muted fine-print">
              {(programsById.get(c.nctId)?.hard ?? [])
                .filter((h) => c.criteria.includes(h.id))
                .map((h) => h.span)
                .join(' · ')}
            </p>
            <div>
              <ReminderToggle nctId={c.nctId} date={c.date} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function NearMissList({ items }: { items: readonly NearMiss[] }) {
  const { t } = usePreferences();
  const { programsById } = usePatient();
  return (
    <ul className="stack stack--sm">
      {items.map((m) => {
        const p = programsById.get(m.nctId);
        const span = p?.hard.find((h) => h.id === m.criterion)?.span;
        return (
          <li key={m.nctId} className="card stack stack--sm">
            <Link to={trialPath(m.nctId)}>{p?.title ?? m.nctId}</Link>
            <p className="cluster cluster--sm muted">
              <Icon name="info" />
              {t(m.reason === 'RESCREENED' ? 'results.nearMissRescreened' : 'results.nearMissTime')}
            </p>
            {span && <blockquote className="rule-quote">{span}</blockquote>}
          </li>
        );
      })}
    </ul>
  );
}
