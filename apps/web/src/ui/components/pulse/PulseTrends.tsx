// Trends: one small bar chart per symptom and one for temperature, over the last two weeks. The bars
// are drawn with design tokens; each chart also has a text summary and a per-day list for screen
// readers, so nothing depends on seeing the colours.
import {
  FEVER_C,
  kgToPounds,
  lastDays,
  SYMPTOMS,
  symptomSeries,
  temperatureSeries,
  weightChange,
  usePreferences,
  usePulse,
  type AgendaContribution,
  type DriftProposal,
  type MessageKey,
  type SymptomId,
} from '../../../application';
import { formatDate, formatNumber } from '../../lib/format';
import { Button } from '../Button';
import { Icon } from '../Icon';

export const TREND_DAYS = 14;
const TEMP_MIN = 36;
const TEMP_MAX = 40;

function Bars({
  label,
  days,
  values,
  bar,
  describe,
  feverLine,
}: {
  label: string;
  days: readonly string[];
  values: readonly (number | null)[];
  bar: (v: number) => string;
  describe: (v: number) => string;
  feverLine?: number;
}) {
  const { t, language } = usePreferences();
  const d = (iso: string) => formatDate(language, iso, { day: 'numeric', month: 'short' });
  return (
    <figure className="stack stack--sm">
      <figcaption className="title-md">{label}</figcaption>
      <div className="trend-chart" aria-hidden="true">
        {feverLine !== undefined && (
          <span className={`trend-fever-line trend-fever-line--${feverLine}`} />
        )}
        {values.map((v, i) => (
          <span
            key={days[i]}
            className={v === null ? 'trend-bar trend-bar--gap' : `trend-bar ${bar(v)}`}
          />
        ))}
      </div>
      <div className="trend-axis" aria-hidden="true">
        <span>{d(days[0] ?? '')}</span>
        <span>{d(days[days.length - 1] ?? '')}</span>
      </div>
      <ul className="visually-hidden">
        {values.map((v, i) => (
          <li key={days[i]}>
            {v === null
              ? t('pulse.trends.noEntry', { date: d(days[i] ?? '') })
              : t('pulse.trends.dayValue', { date: d(days[i] ?? ''), value: describe(v) })}
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Temperature on the 0–4 bar scale: 36 °C and below is empty, 40 °C and above is full. */
const tempStep = (c: number): number =>
  Math.max(0, Math.min(4, Math.round(((c - TEMP_MIN) / (TEMP_MAX - TEMP_MIN)) * 4)));

export function PulseTrends() {
  const { t, language } = usePreferences();
  const { checkins, today } = usePulse();
  const days = lastDays(today, TREND_DAYS);
  if (checkins.length === 0) return <p className="muted">{t('pulse.trends.none')}</p>;
  const temps = temperatureSeries(checkins, today, TREND_DAYS);
  const shown: SymptomId[] = SYMPTOMS.filter((s) =>
    symptomSeries(checkins, s, today, TREND_DAYS).some((v) => v !== null && v > 0),
  );
  const level = (v: number) => t(`pulse.scale.severity${v}` as MessageKey);
  const weight = weightChange(checkins, today);
  // Shown in the unit the check-in offers first (pounds in English, else kilograms).
  const mass = (kg: number) =>
    language === 'en'
      ? `${formatNumber(language, kgToPounds(kg))} lb`
      : `${formatNumber(language, kg)} kg`;
  const day = (iso: string) => formatDate(language, iso, { day: 'numeric', month: 'short' });
  return (
    <section className="stack" aria-labelledby="pulse-trends-title">
      <div className="stack stack--sm">
        <h2 id="pulse-trends-title" className="title-lg cluster cluster--sm">
          <Icon name="trend" />
          {t('pulse.trends.title')}
        </h2>
        <p className="muted">{t('pulse.trends.lede')}</p>
        {weight && (
          <p>
            {t('pulse.trends.weight', {
              from: mass(weight.fromKg),
              fromDate: day(weight.fromDate),
              to: mass(weight.toKg),
              toDate: day(weight.toDate),
            })}
          </p>
        )}
      </div>
      <div className="grid trend-grid">
        {temps.some((v) => v !== null) && (
          <div className="card stack stack--sm">
            <Bars
              label={t('pulse.trends.temperature')}
              days={days}
              values={temps}
              feverLine={tempStep(FEVER_C)}
              bar={(c) =>
                `trend-bar--h${tempStep(c)}${Math.round(c * 10) >= FEVER_C * 10 ? ' trend-bar--fever' : ''}`
              }
              describe={(c) => `${formatNumber(language, c)} °C`}
            />
            <p className="fine-print muted">{t('pulse.trends.feverLine')}</p>
          </div>
        )}
        {shown.map((s) => (
          <div key={s} className="card stack stack--sm">
            <Bars
              label={t(`pulse.symptoms.${s}`)}
              days={days}
              values={symptomSeries(checkins, s, today, TREND_DAYS)}
              bar={(v) => `trend-bar--h${v}${v >= 3 ? ' trend-bar--high' : ''}`}
              describe={level}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

export function DriftCard({ proposal }: { proposal: DriftProposal }) {
  const { t } = usePreferences();
  const { actions } = usePulse();
  return (
    <section className="card card--accent stack stack--sm" aria-labelledby="pulse-drift-title">
      <h2 id="pulse-drift-title" className="title-lg cluster cluster--sm">
        <Icon name="activity" />
        {t('pulse.drift.title')}
      </h2>
      <p>{t('pulse.drift.body', { days: proposal.days, window: proposal.window })}</p>
      <p>
        <strong>{t('pulse.drift.question', { value: proposal.value })}</strong>
      </p>
      <p className="fine-print muted">
        {t(proposal.value >= 3 ? 'pulse.drift.ecog3' : 'pulse.drift.ecog2')}
      </p>
      <p className="fine-print muted">{t('pulse.drift.careTeam')}</p>
      <div className="cluster cluster--sm">
        <Button onClick={() => actions.confirmDrift(proposal)}>{t('pulse.drift.confirm')}</Button>
        <Button variant="ghost" onClick={() => actions.dismissDrift(proposal)}>
          {t('pulse.drift.dismiss')}
        </Button>
      </div>
    </section>
  );
}

/** One agenda line in the active language (its params are numbers and dates). */
export function agendaText(
  t: ReturnType<typeof usePreferences>['t'],
  language: ReturnType<typeof usePreferences>['language'],
  item: AgendaContribution,
): string {
  const params = Object.fromEntries(
    Object.entries(item.params).map(([k, v]) => [
      k,
      k === 'date' && typeof v === 'string'
        ? formatDate(language, v, { day: 'numeric', month: 'long' })
        : typeof v === 'number'
          ? formatNumber(language, v)
          : v,
    ]),
  );
  return t(item.messageKey as MessageKey, params);
}

export function PulseAgenda() {
  const { t, language } = usePreferences();
  const { agenda } = usePulse();
  if (agenda.length === 0) return null;
  return (
    <section className="card stack stack--sm" aria-labelledby="pulse-agenda-title">
      <h2 id="pulse-agenda-title" className="title-lg cluster cluster--sm">
        <Icon name="stethoscope" />
        {t('pulse.agenda.title')}
      </h2>
      <p className="muted">{t('pulse.agenda.lede')}</p>
      <ul className="bullets">
        {agenda.map((a) => (
          <li key={a.id}>{agendaText(t, language, a)}</li>
        ))}
      </ul>
    </section>
  );
}
