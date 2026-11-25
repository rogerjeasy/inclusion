// Visit Loop's building blocks: the visit form and list, the proactive Door Check alert, the
// agenda card (print and the encrypted Round-Trip link) and the dashboard's next-visit card.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  nearestClosingKm,
  reminderIcs,
  usePatient,
  usePreferences,
  useVisitLoop,
  type DoorAlert,
  type Language,
  type SharedBrief,
  type Visit,
  type VisitError,
  type VisitInput,
} from '../../../application';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { PATHS, trialPath } from '../../routing/paths';
import { Alert } from '../Alert';
import { Button, ButtonLink } from '../Button';
import { Icon } from '../Icon';
import { TextField } from '../TextField';
import { AgendaList, agendaLine } from './AgendaList';
import { DrugExplainer } from './DrugExplainer';

export const longDate = (language: Language, iso: string) =>
  formatDate(language, iso, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

function download(text: string, name: string) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function VisitForm({ initial, onDone }: { initial?: Visit; onDone?: () => void }) {
  const { t } = usePreferences();
  const { actions } = useVisitLoop();
  const { now } = usePatient();
  const [date, setDate] = useState(initial?.date ?? now);
  const [time, setTime] = useState(initial?.time ?? '');
  const [clinician, setClinician] = useState(initial?.clinician ?? '');
  const [place, setPlace] = useState(initial?.place ?? '');
  const [error, setError] = useState<VisitError | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input: VisitInput = { date, clinician, place, ...(time !== '' && { time }) };
    const err = initial ? actions.editVisit(initial.id, input) : actions.addVisit(input);
    setError(err);
    if (err) return;
    if (!initial) {
      setClinician('');
      setPlace('');
      setTime('');
    }
    onDone?.();
  };
  return (
    <form
      className="stack stack--sm"
      onSubmit={submit}
      aria-label={t(initial ? 'visitLoop.editTitle' : 'visitLoop.addTitle')}
    >
      <div className="grid">
        <TextField
          label={t('visitLoop.date')}
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={error === 'DATE_INVALID' ? t('visitLoop.errors.DATE_INVALID') : undefined}
        />
        <TextField
          label={t('visitLoop.time')}
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          error={error === 'TIME_INVALID' ? t('visitLoop.errors.TIME_INVALID') : undefined}
        />
        <TextField
          label={t('visitLoop.clinician')}
          placeholder={t('visitLoop.clinicianHint')}
          value={clinician}
          maxLength={120}
          onChange={(e) => setClinician(e.target.value)}
        />
        <TextField
          label={t('visitLoop.place')}
          placeholder={t('visitLoop.placeHint')}
          value={place}
          maxLength={120}
          onChange={(e) => setPlace(e.target.value)}
        />
      </div>
      {error === 'TOO_LONG' && <Alert tone="error">{t('visitLoop.errors.TOO_LONG')}</Alert>}
      <div className="cluster cluster--sm">
        <Button type="submit">
          <Icon name="calendar" />
          {t('visitLoop.save')}
        </Button>
        {onDone && initial && (
          <Button variant="ghost" onClick={onDone}>
            {t('visitLoop.cancel')}
          </Button>
        )}
      </div>
    </form>
  );
}

function VisitRow({ visit }: { visit: Visit }) {
  const { t, language } = usePreferences();
  const { actions } = useVisitLoop();
  const { now } = usePatient();
  const [editing, setEditing] = useState(false);
  if (editing) return <VisitForm initial={visit} onDone={() => setEditing(false)} />;
  const day = longDate(language, visit.date);
  const who = [visit.clinician, visit.place].filter((x) => x !== '').join(' · ');
  return (
    <li className="visit-row">
      <span className="visit-row__body stack stack--sm">
        <strong className="cluster cluster--sm">
          <Icon name="calendar" />
          {visit.time ? t('visitLoop.visitAt', { date: day, time: visit.time }) : day}
          {visit.date === now && <span className="chip">{t('visitLoop.today')}</span>}
        </strong>
        {who !== '' && <span className="muted">{who}</span>}
      </span>
      <span className="cluster cluster--sm">
        <Button variant="ghost" onClick={() => setEditing(true)}>
          {t('visitLoop.edit')}
        </Button>
        <Button variant="ghost" onClick={() => actions.deleteVisit(visit.id)}>
          <Icon name="trash" />
          {t('visitLoop.delete')}
        </Button>
      </span>
    </li>
  );
}

export function VisitList() {
  const { t } = usePreferences();
  const { upcoming, actions, sample } = useVisitLoop();
  const { isDemo, notifications, actions: pa } = usePatient();
  const title = t('visitLoop.notifyTitle');
  return (
    <section className="card stack stack--sm no-print" aria-labelledby="visits-title">
      <h2 id="visits-title" className="title-lg">
        {t('visitLoop.upcomingTitle')}
      </h2>
      {upcoming.length === 0 ? (
        <p className="muted">{t('visitLoop.noVisits')}</p>
      ) : (
        <ul className="stack">
          {upcoming.map((v) => (
            <VisitRow key={v.id} visit={v} />
          ))}
        </ul>
      )}
      {isDemo && sample && upcoming.length === 0 && (
        <div>
          <Button variant="secondary" onClick={() => actions.addSampleVisit()}>
            <Icon name="sparkles" />
            {t('visitLoop.addSample')}
          </Button>
        </div>
      )}
      <h3 className="title-md">{t('visitLoop.addTitle')}</h3>
      <VisitForm />
      <p className="fine-print muted">{t('visitLoop.reminderNote')}</p>
      {upcoming.length > 0 && (
        <div className="cluster cluster--sm">
          <Button
            variant="secondary"
            onClick={() =>
              download(
                reminderIcs(
                  upcoming.map((v) => v.date),
                  { title, body: t('visitLoop.notifyBody') },
                  new Date(),
                ),
                'inclusion-visits.ics',
              )
            }
          >
            <Icon name="calendar" />
            {t('visitLoop.ics')}
          </Button>
          {notifications === 'default' && (
            <Button variant="ghost" onClick={() => void pa.requestNotifications()}>
              <Icon name="bell" />
              {t('visitLoop.notifyAsk')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function DoorAlertCard({ alert }: { alert: DoorAlert }) {
  const { t, language } = usePreferences();
  const { actions } = useVisitLoop();
  const n = (x: number) => formatNumber(language, x);
  const one = pluralOf(language, alert.closes.length) === 'one';
  const nearest = nearestClosingKm(alert);
  const body =
    nearest === null
      ? one
        ? 'visitLoop.alertBodyOne'
        : 'visitLoop.alertBody'
      : one
        ? 'visitLoop.alertBodyOneNear'
        : 'visitLoop.alertBodyNear';
  return (
    <section
      className="card door-alert stack stack--sm"
      aria-labelledby={`alert-${alert.therapyClass}`}
      role="alert"
    >
      <h2
        id={`alert-${alert.therapyClass}`}
        className="title-lg cluster cluster--sm door-alert__title"
      >
        <Icon name="alert" />
        {t('visitLoop.alertTitle')}
      </h2>
      <p>
        <strong>
          {t(body, {
            drug: alert.drug,
            count: n(alert.closes.length),
            ...(nearest !== null && { km: n(Math.round(nearest)) }),
          })}
        </strong>
      </p>
      <ul className="stack stack--sm">
        {alert.closes.map((c) => (
          <li key={c.nctId} className="cluster cluster--between">
            <Link to={trialPath(c.nctId)}>{c.title}</Link>
            <span className="muted">
              <span className="nct">{c.nctId}</span>
              {c.distanceKm !== null && ` · ${t('common.km', { km: n(Math.round(c.distanceKm)) })}`}
            </span>
          </li>
        ))}
      </ul>
      <p>{t('visitLoop.alertAsk')}</p>
      <div className="no-print">
        <DrugExplainer drug={alert.drug} />
      </div>
      <p className="fine-print muted">
        {t('visitLoop.alertUntil', { date: longDate(language, alert.expiresOn) })}
      </p>
      <div className="cluster cluster--sm no-print">
        <ButtonLink to={PATHS.doorCheck} variant="secondary">
          <Icon name="door" />
          {t('visitLoop.openDoorCheck')}
        </ButtonLink>
        <Button variant="ghost" onClick={() => actions.dismissAlert(alert.therapyClass)}>
          {t('visitLoop.dismiss')}
        </Button>
      </div>
    </section>
  );
}

const linkOf = (s: SharedBrief) => `${location.origin}/b/${s.id}#${s.key}`;

export function AgendaCard() {
  const { t, language } = usePreferences();
  const { agenda, next, actions } = useVisitLoop();
  const { insights } = usePatient();
  const [shared, setShared] = useState<SharedBrief | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  // Optional polishing of the wording, on this device only; the ranking and the link are unchanged.
  const [polish, setPolish] = useState<{
    readonly agenda: typeof agenda;
    readonly lines: Readonly<Record<string, string>>;
  } | null>(null);
  const [polishNote, setPolishNote] = useState<'UNAVAILABLE' | 'NOTHING' | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [polishing, setPolishing] = useState(false);
  // A new agenda (a save, a new symptom) means the old rewrites no longer match it.
  const polished = polish && polish.agenda === agenda && !showOriginal ? polish.lines : undefined;
  const hasPolish = polish !== null && polish.agenda === agenda;
  const runPolish = async () => {
    setPolishing(true);
    setPolishNote(null);
    try {
      const lines = agenda.flatMap((a) => agendaLine(t, language, a) ?? []);
      const r = await actions.polishAgenda(lines);
      if (r === 'UNAVAILABLE') setPolishNote('UNAVAILABLE');
      else if (Object.keys(r).length === 0) setPolishNote('NOTHING');
      else {
        setPolish({ agenda, lines: r });
        setShowOriginal(false);
      }
    } finally {
      setPolishing(false);
    }
  };
  const share = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setShared(await actions.shareAgenda(next));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card print-area stack stack--sm" aria-labelledby="agenda-title">
      <h2 id="agenda-title" className="title-lg cluster cluster--sm">
        <Icon name="checklist" />
        {t('visitLoop.agendaTitle')}
      </h2>
      {next && (
        <p className="fine-print muted">
          {t('visitLoop.agendaFor', { date: longDate(language, next.date) })}
        </p>
      )}
      <p className="muted no-print">{t('visitLoop.agendaLede')}</p>
      {agenda.length === 0 ? (
        <p className="muted">{t('visitLoop.agendaEmpty')}</p>
      ) : (
        <AgendaList items={agenda} polished={polished} />
      )}
      {polished && (
        <p className="fine-print muted cluster cluster--sm">
          <Icon name="device" />
          {t('visitLoop.polished')}
        </p>
      )}
      <p className="fine-print">{t('visitLoop.careTeamDecides')}</p>
      {agenda.length > 0 && (
        <div className="cluster cluster--sm no-print">
          {hasPolish ? (
            <Button variant="ghost" onClick={() => setShowOriginal((x) => !x)}>
              {t(showOriginal ? 'visitLoop.polishShow' : 'visitLoop.polishOriginal')}
            </Button>
          ) : (
            <Button variant="ghost" busy={polishing} onClick={() => void runPolish()}>
              <Icon name="device" />
              {t('visitLoop.polish')}
            </Button>
          )}
        </div>
      )}
      {polishNote && (
        <p className="fine-print muted no-print" aria-live="polite">
          {t(
            polishNote === 'UNAVAILABLE'
              ? 'visitLoop.polishUnavailable'
              : 'visitLoop.polishNothing',
          )}
        </p>
      )}
      {agenda.length > 0 && (
        <div className="cluster cluster--sm no-print">
          <Button variant="secondary" onClick={() => window.print()}>
            <Icon name="file" />
            {t('visitLoop.print')}
          </Button>
          {insights && (
            <Button onClick={() => void share()} busy={busy}>
              <Icon name="lock" />
              {t('visitLoop.share')}
            </Button>
          )}
        </div>
      )}
      {failed && <Alert tone="error">{t('visitLoop.shareFailed')}</Alert>}
      {shared && (
        <div className="stack stack--sm no-print">
          <Alert>
            {t('visitLoop.shared', {
              date: formatDate(language, shared.expiresAt, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }),
            })}
          </Alert>
          <code className="scroll-x">{linkOf(shared)}</code>
          <div className="cluster cluster--sm">
            <Button
              variant="secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(linkOf(shared))
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false))
              }
            >
              <Icon name="link" />
              {copied ? t('visitLoop.copied') : t('visitLoop.copy')}
            </Button>
            <ButtonLink to={PATHS.careBrief} variant="ghost">
              {t('visitLoop.openBrief')}
            </ButtonLink>
          </div>
          <p className="fine-print muted">{t('visitLoop.answersHint')}</p>
          {hasPolish && <p className="fine-print muted">{t('visitLoop.polishShareNote')}</p>}
        </div>
      )}
    </section>
  );
}

/** Today's card: the next visit and how many questions are ready. */
export function NextVisitCard() {
  const { t, language } = usePreferences();
  const { next, agenda, alerts } = useVisitLoop();
  return (
    <section className="card stack stack--sm" aria-labelledby="next-visit-title">
      <h2 id="next-visit-title" className="title-md cluster cluster--sm">
        <Icon name="calendar" />
        {t('visitLoop.nextTitle')}
      </h2>
      <p>{next ? longDate(language, next.date) : t('visitLoop.nextNone')}</p>
      {agenda.length > 0 && (
        <p className="muted">
          {t('visitLoop.nextQuestions', { count: formatNumber(language, agenda.length) })}
        </p>
      )}
      {alerts.length > 0 && (
        <p className="cluster cluster--sm door-alert__title">
          <Icon name="alert" />
          {t('visitLoop.alertTitle')}
        </p>
      )}
      <div>
        <ButtonLink to={PATHS.visits} variant="secondary">
          {t('visitLoop.openVisits')}
        </ButtonLink>
      </div>
    </section>
  );
}
