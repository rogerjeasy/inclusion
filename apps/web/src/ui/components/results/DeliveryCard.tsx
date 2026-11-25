// One delivery of new results (RBC-02 to RBC-07): each lab value with its trend and the "what changed
// since last time" line, each report read on the device, the questions for the care team, and,
// once the patient adds the values to their facts, the trial doors they opened or closed.
import { Link } from 'react-router-dom';
import {
  deliveryQuestions,
  doorAnnouncements,
  flagOf,
  publicTest,
  questionsHeading,
  trendOf,
  usePatient,
  usePreferences,
  useResults,
  type Delivery,
  type LabValue,
  type Language,
  type Translate,
  type Trend,
} from '../../../application';
import { tDynamic } from '../../lib/facts';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { PATHS, trialPath } from '../../routing/paths';
import { Button, ButtonLink } from '../Button';
import { Icon } from '../Icon';
import { ReportReading } from './ReportReading';
import { TestExplainer } from './TestExplainer';
import { TrendChart } from './TrendChart';

const plural = (language: Language, n: number) =>
  pluralOf(language, n) === 'one' ? 'One' : 'Other';

/** "Up from 0.9 on 6 Nov. Back inside the lab's range." */
export function changeLine(t: Translate, language: Language, trend: Trend): string {
  const c = trend.change;
  if (!c) return '';
  const n = (v: number) => formatNumber(language, v);
  const date = c.fromDate
    ? formatDate(language, c.fromDate, { day: 'numeric', month: 'short' })
    : '';
  const head =
    c.kind === 'FIRST'
      ? t('inbox.labs.change.FIRST')
      : t(`inbox.labs.change.${c.kind}`, { from: n(c.from ?? 0), date });
  const range =
    c.range === 'BACK_IN_RANGE'
      ? ` ${t('inbox.labs.change.back')}`
      : c.range === 'OUT_OF_RANGE'
        ? ` ${t('inbox.labs.change.out')}`
        : '';
  return `${head}${range}`;
}

function rangeText(
  t: Translate,
  language: Language,
  l: Pick<LabValue, 'low' | 'high'>,
): string | null {
  const n = (v: number) => formatNumber(language, v);
  if (l.low !== undefined && l.high !== undefined)
    return t('inbox.labs.range', { low: n(l.low), high: n(l.high) });
  if (l.low !== undefined) return t('inbox.labs.rangeLow', { low: n(l.low) });
  if (l.high !== undefined) return t('inbox.labs.rangeHigh', { high: n(l.high) });
  return null;
}

function LabRow({ lab, history }: { lab: LabValue; history: readonly LabValue[] }) {
  const { t, language } = usePreferences();
  const trend = trendOf(
    history.filter((h) => h.date <= lab.date),
    lab.code,
  );
  const flag = flagOf(lab);
  const name = tDynamic(t, `resultsTests.${lab.code}.name`, publicTest(lab.code)?.abbr ?? lab.code);
  const range = rangeText(t, language, lab);
  return (
    <li className="lab-row stack stack--sm">
      <div className="cluster cluster--between">
        <h4 className="title-md">{name}</h4>
        <span className={`status-tag lab-flag lab-flag--${flag.toLowerCase()}`}>
          {flag === 'LOW' || flag === 'HIGH' ? <Icon name="alert" /> : <Icon name="check" />}
          {t(`inbox.labs.flag.${flag}`)}
        </span>
      </div>
      <p className="lab-row__value">
        <strong>{formatNumber(language, lab.value)}</strong> {lab.unit}
        {range && <span className="fine-print"> · {range}</span>}
      </p>
      <p className="lab-row__change">{changeLine(t, language, trend)}</p>
      {trend.points.length > 1 && (
        <TrendChart trend={trend} label={t('inbox.labs.trendLabel', { test: name })} />
      )}
      <TestExplainer testId={lab.code} />
    </li>
  );
}

function Doors({ delivery }: { delivery: Delivery }) {
  const { t, language } = usePreferences();
  const { results } = useResults();
  const { programsById } = usePatient();
  const doors = delivery.doors;
  if (!doors) return <p className="fine-print">{t('inbox.addedNoTrials')}</p>;
  const lines = doorAnnouncements(delivery, results.labs);
  const nothing = lines.length === 0 && doors.opened.length === 0 && doors.closed.length === 0;
  const title = (id: string) => programsById.get(id)?.title ?? id;
  return (
    <section className="door-news stack stack--sm" aria-live="polite">
      {nothing && <p>{t('inbox.addedNone')}</p>}
      {lines.map((a) => {
        const group = t(`inbox.doors.groups.${a.category}`);
        const test = publicTest(a.lab.code)?.abbr ?? a.lab.code;
        const value = formatNumber(language, a.lab.value);
        return (
          <p key={a.category} className="door-news__lead">
            <Icon name="door" />
            <span>
              {t(a.back ? 'inbox.doors.leadBack' : 'inbox.doors.leadNow', { test, value })}{' '}
              {a.nowPass.length > 0 &&
                t(`inbox.doors.pass${plural(language, a.nowPass.length)}`, {
                  count: formatNumber(language, a.nowPass.length),
                  group,
                })}{' '}
              {a.nowFail.length > 0 &&
                t(`inbox.doors.fail${plural(language, a.nowFail.length)}`, {
                  count: formatNumber(language, a.nowFail.length),
                  group,
                })}
            </span>
          </p>
        );
      })}
      {lines.length > 0 && (
        <ul className="cluster cluster--sm">
          {[...new Set(lines.flatMap((a) => [...a.nowPass, ...a.nowFail]))].map((id) => (
            <li key={id}>
              <Link className="chip" to={trialPath(id)}>
                <span className="nct">{id}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {doors.opened.length > 0 && (
        <div className="stack stack--sm">
          <h5 className="eyebrow">{t('inbox.doors.openedTitle')}</h5>
          <ul className="stack stack--sm">
            {doors.opened.map((d) => (
              <li key={d.nctId}>
                <Link to={trialPath(d.nctId)}>{title(d.nctId)}</Link>{' '}
                <span className="nct">{d.nctId}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {doors.closed.length > 0 && (
        <div className="stack stack--sm">
          <h5 className="eyebrow">{t('inbox.doors.closedTitle')}</h5>
          <ul className="stack stack--sm">
            {doors.closed.map((d) => (
              <li key={d.nctId}>
                <Link to={trialPath(d.nctId)}>{title(d.nctId)}</Link>{' '}
                <span className="nct">{d.nctId}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <ButtonLink to={PATHS.results} variant="secondary">
          <Icon name="flask" />
          {t('inbox.doors.viewTrials')}
        </ButtonLink>
      </div>
    </section>
  );
}

export function DeliveryCard({ delivery }: { delivery: Delivery }) {
  const { t, language } = usePreferences();
  const { results, actions } = useResults();
  const { state, now } = usePatient();
  const questions = deliveryQuestions(delivery, results.labs);
  const heading = questionsHeading(state.visitLoop, now);
  const status =
    delivery.status === 'ADDED'
      ? 'statusAdded'
      : delivery.status === 'SEEN'
        ? 'statusSeen'
        : 'statusNew';
  return (
    <article className="card stack stack--md delivery" aria-labelledby={`delivery-${delivery.id}`}>
      <header className="cluster cluster--between">
        <h3 id={`delivery-${delivery.id}`} className="title-lg">
          {t('inbox.delivery.from', {
            source: delivery.label,
            date: formatDate(language, delivery.at, { dateStyle: 'medium' }),
          })}
        </h3>
        <span className="badge">{t(`inbox.delivery.${status}`)}</span>
      </header>
      {delivery.backfill > 0 && (
        <p className="fine-print">
          {t(`inbox.delivery.backfill${plural(language, delivery.backfill)}`, {
            count: formatNumber(language, delivery.backfill),
          })}
        </p>
      )}
      {delivery.dropped !== undefined && delivery.dropped > 0 && (
        <p className="fine-print">
          {t(`inbox.delivery.dropped${plural(language, delivery.dropped)}`, {
            count: formatNumber(language, delivery.dropped),
          })}
        </p>
      )}
      {delivery.labs.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="eyebrow">{t('inbox.labs.title')}</h3>
          <ul className="grid grid--labs">
            {delivery.labs.map((l) => (
              <LabRow key={`${l.code}|${l.date}`} lab={l} history={results.labs} />
            ))}
          </ul>
        </section>
      )}
      {delivery.reports.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="eyebrow">{t('inbox.reports.title')}</h3>
          {delivery.reports.map((r) => (
            <div key={`${r.code}|${r.date}|${r.title}`} className="stack stack--sm">
              <ReportReading report={r} />
              <TestExplainer testId={r.code} />
            </div>
          ))}
        </section>
      )}
      <p className="fine-print cluster cluster--sm">
        <Icon name="info" />
        {t('inbox.notMeaning')}
      </p>
      {questions.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="title-md">{t(heading.key, heading.params)}</h3>
          <p className="fine-print">{t('inbox.questions.hint')}</p>
          <ol className="stack stack--sm questions">
            {questions.map((q) => (
              <li key={q.id}>{t(q.key, q.params)}</li>
            ))}
          </ol>
        </section>
      )}
      {delivery.status === 'ADDED' ? (
        <Doors delivery={delivery} />
      ) : (
        delivery.candidates.length > 0 && (
          <div className="stack stack--sm">
            <div>
              <Button onClick={() => actions.addToFacts(delivery.id)}>
                <Icon name="checklist" />
                {t('inbox.add')}
              </Button>
            </div>
            <p className="fine-print">{t('inbox.addHint')}</p>
          </div>
        )
      )}
    </article>
  );
}
