// Eligibility Calendar reminders (MAT-07): a per-trial toggle, a calendar file with only the quiet
// text, the browser-notification choice, the in-app card on the day, and the watcher that sends
// the quiet notification once a reminder is due. Lock-screen text never names a trial (PRV-11).
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  arrivedReminders,
  dueReminders,
  hasReminder,
  reminderIcs,
  usePatient,
  usePreferences,
} from '../../../application';
import { formatDate } from '../../lib/format';
import { trialPath } from '../../routing/paths';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function ReminderToggle({ nctId, date }: { nctId: string; date: string }) {
  const { t } = usePreferences();
  const { state, actions } = usePatient();
  const on = hasReminder(state.reminders ?? [], nctId);
  return (
    <Button
      variant={on ? 'secondary' : 'ghost'}
      aria-pressed={on}
      onClick={() => actions.toggleReminder(nctId, date)}
    >
      <Icon name={on ? 'check' : 'calendar'} />
      {on ? t('reminder.on') : t('reminder.remind')}
    </Button>
  );
}

function download(text: string) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'inclusion-reminders.ics';
  a.click();
  URL.revokeObjectURL(url);
}

/** Under the Coming up list: the calendar file and the browser-notification choice. */
export function ReminderOptions() {
  const { t } = usePreferences();
  const { state, actions, notifications } = usePatient();
  const reminders = state.reminders ?? [];
  if (reminders.length === 0) return null;
  const title = t('reminder.notifyTitle');
  return (
    <div className="card stack stack--sm">
      <div className="cluster cluster--sm">
        <Button
          variant="secondary"
          onClick={() =>
            download(
              reminderIcs(
                reminders.map((r) => r.date),
                { title, body: t('reminder.notifyBody') },
                new Date(),
              ),
            )
          }
        >
          <Icon name="calendar" />
          {t('reminder.ics')}
        </Button>
        {notifications === 'default' && (
          <Button variant="ghost" onClick={() => void actions.requestNotifications()}>
            <Icon name="bell" />
            {t('reminder.notifyAsk')}
          </Button>
        )}
      </div>
      <p className="fine-print muted">{t('reminder.icsHint', { title })}</p>
      <p className="fine-print muted" role="status">
        {notifications === 'granted' && t('reminder.notifyOn', { title })}
        {notifications === 'denied' && t('reminder.notifyDenied')}
        {notifications === 'unsupported' && t('reminder.notifyUnsupported')}
        {notifications === 'default' && t('reminder.inApp')}
      </p>
    </div>
  );
}

/** Mounted in every workspace screen: once a reminder's day comes, one quiet notification. */
export function ReminderWatcher() {
  const { t } = usePreferences();
  const { ready, state, now, actions } = usePatient();
  const due = dueReminders(state.reminders ?? [], now).length;
  useEffect(() => {
    if (ready && due > 0)
      actions.notifyDueReminders(t('reminder.notifyTitle'), t('reminder.notifyBody'));
    // `actions` is rebuilt every render; the count and readiness are what matter here.
  }, [ready, due]);
  return null;
}

/** The dashboard's card on the day: inside the app, the trials may be named. */
export function ArrivedReminders() {
  const { t, language } = usePreferences();
  const { state, now, programsById, actions } = usePatient();
  const arrived = arrivedReminders(state.reminders ?? [], now);
  if (arrived.length === 0) return null;
  return (
    <section className="card card--accent stack stack--sm" aria-labelledby="arrived-title">
      <h2 id="arrived-title" className="title-lg cluster cluster--sm">
        <Icon name="calendar" />
        {t('reminder.arrivedTitle')}
      </h2>
      <p className="muted">{t('reminder.arrivedBody')}</p>
      <ul className="stack stack--sm">
        {arrived.map((r) => (
          <li key={r.nctId} className="cluster cluster--between">
            <span className="stack stack--sm">
              <Link to={trialPath(r.nctId)}>{programsById.get(r.nctId)?.title ?? r.nctId}</Link>
              <span className="fine-print muted">
                {t('calendar.entry', {
                  date: formatDate(language, r.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }),
                })}
              </span>
            </span>
            <Button variant="ghost" onClick={() => actions.dismissReminder(r.nctId)}>
              {t('reminder.dismiss')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
