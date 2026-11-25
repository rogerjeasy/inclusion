// One path in the side-by-side comparison: what it leaves open, its burden, travel and timeline.
import { Link } from 'react-router-dom';
import { usePreferences, type DoorRef, type PathColumn } from '../../../application';
import { burdenValue } from '../../lib/burden';
import { durationText, monthsText, pathName } from '../../lib/crossroads';
import { tDynamic } from '../../lib/facts';
import { formatDate, formatNumber } from '../../lib/format';
import { trialPath } from '../../routing/paths';
import { Icon } from '../Icon';
import { Timeline } from './Timeline';

const STATUS_KEY = {
  NO_DATE: 'crossroads.statusNO_DATE',
  UNKNOWN_TRIAL: 'crossroads.statusUNKNOWN_TRIAL',
  UNKNOWN_CLASS: 'crossroads.statusUNKNOWN_CLASS',
} as const;

function Doors({
  title,
  doors,
  quotes,
}: {
  title: string;
  doors: readonly DoorRef[];
  quotes?: boolean;
}) {
  const { t } = usePreferences();
  if (doors.length === 0) return null;
  return (
    <details className="crossroads-doors">
      <summary>
        {title} ({doors.length})
      </summary>
      <ul className="stack stack--sm">
        {doors.map((d) => (
          <li key={d.nctId} className="stack stack--sm">
            <Link to={trialPath(d.nctId)}>{d.title}</Link>
            <span className="nct">{d.nctId}</span>
            {quotes && d.spans.length > 0 && (
              <>
                <span className="fine-print">{t('crossroads.because')}</span>
                {d.spans.map((s, k) => (
                  <blockquote key={k} className="rule-quote">
                    {s}
                  </blockquote>
                ))}
              </>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PathCard({
  column,
  months,
  span,
}: {
  column: PathColumn;
  months: number;
  span: number;
}) {
  const { t, language } = usePreferences();
  const n = (x: number) => formatNumber(language, x);
  const c = column.cells;
  const ok = column.status === 'OK';
  const travel = column.outcome.travel;
  return (
    <article
      className="card stack stack--sm crossroads-card"
      aria-labelledby={`path-${column.letter}`}
    >
      <header className="stack stack--sm">
        <h3 id={`path-${column.letter}`} className="title-md cluster cluster--sm">
          <span className="crossroads-letter" aria-hidden="true">
            {column.letter}
          </span>
          <span>
            {t('crossroads.pathLabel', { letter: column.letter })}: {pathName(t, column)}
          </span>
        </h3>
        {column.trialTitle && <p className="fine-print">{column.trialTitle}</p>}
      </header>

      {!ok ? (
        <p className="fine-print">
          {t(STATUS_KEY[column.status as Exclude<typeof column.status, 'OK'>])}
        </p>
      ) : (
        <>
          <dl className="crossroads-counts">
            <div id={`cell-${c.open.id}`}>
              <dt>{t('crossroads.rowOpen')}</dt>
              <dd>{n(Number(c.open.value))}</dd>
            </div>
            <div id={`cell-${c.closed.id}`}>
              <dt>
                <Icon name="alert" />
                {t('crossroads.rowClosed')}
              </dt>
              <dd>{n(Number(c.closed.value))}</dd>
            </div>
            <div id={`cell-${c.after.id}`}>
              <dt>
                <Icon name="door" />
                {t('crossroads.rowAfterShort', { months: monthsText(t, language, months) })}
              </dt>
              <dd>{n(Number(c.after.value))}</dd>
            </div>
            <div id={`cell-${c.dates.id}`}>
              <dt>
                <Icon name="calendar" />
                {t('crossroads.rowDates')}
              </dt>
              <dd>{n(Number(c.dates.value))}</dd>
            </div>
          </dl>
          <p className="crossroads-headline">
            {t('crossroads.headline', {
              closed: n(Number(c.closed.value)),
              open: n(Number(c.open.value)),
              after: n(Number(c.after.value)),
              months: monthsText(t, language, months),
            })}
          </p>

          {column.outcome.ownGroup && (
            <p className="fine-print">
              {t('crossroads.ownTrial', { group: t(`groups.${column.outcome.ownGroup}`) })}
            </p>
          )}

          <Timeline column={column} span={span} />

          <section className="stack stack--sm" aria-label={t('crossroads.burden')}>
            <h4 className="crossroads-subhead">{t('crossroads.burden')}</h4>
            {column.kind === 'THERAPY' ? (
              <p className="fine-print">{t('crossroads.therapyBurden')}</p>
            ) : column.kind === 'WATCH' ? (
              <p className="fine-print">{t('crossroads.watchBurden')}</p>
            ) : column.burden.length === 0 ? (
              <p className="fine-print">{t('crossroads.noBurden')}</p>
            ) : (
              <ul className="bullets fine-print">
                {column.burden.map((b) => (
                  <li key={b.item}>
                    {tDynamic(t, `burden.${b.item}`, b.item)}: {burdenValue(t, language, b.value)}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="stack stack--sm" aria-label={t('crossroads.travel')}>
            <h4 className="crossroads-subhead">{t('crossroads.travel')}</h4>
            <p className="fine-print">
              {column.kind === 'THERAPY' || column.kind === 'WATCH'
                ? t('crossroads.usualClinic')
                : !travel
                  ? t('crossroads.noTravel')
                  : travel.monthlyMinutes === null
                    ? t('crossroads.travelKmOnly', { km: n(Math.round(travel.km)) })
                    : t('crossroads.travelLine', {
                        km: n(Math.round(travel.km)),
                        duration: durationText(language, travel.monthlyMinutes),
                      })}
            </p>
            {travel && column.kind !== 'THERAPY' && column.kind !== 'WATCH' && (
              <p className="fine-print">
                {t('crossroads.travelTrip', {
                  duration: durationText(language, travel.roundTripMinutes),
                })}
              </p>
            )}
          </section>

          <Doors title={t('crossroads.closedList')} doors={column.closed} quotes />
          <Doors title={t('crossroads.stillOpenList')} doors={column.stillOpen} />
          <Doors title={t('crossroads.openedList')} doors={column.opened} />
          {column.opensOn.length > 0 && (
            <details className="crossroads-doors">
              <summary>
                {t('crossroads.datesList')} ({column.opensOn.length})
              </summary>
              <ul className="stack stack--sm">
                {column.opensOn.map((d) => (
                  <li key={d.nctId}>
                    <Link to={trialPath(d.nctId)}>{d.title}</Link>{' '}
                    <span className="muted">
                      {formatDate(language, d.date, {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </article>
  );
}
