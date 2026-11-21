// The clinic's numbers (onboarding and settings) and the daily reminder. Both stay in the
// encrypted vault on this device; the reminder's text never mentions health.
import { useState, type FormEvent } from 'react';
import {
  dailyReminderIcs,
  DEFAULT_REMINDER_TIME,
  usePatient,
  usePreferences,
  usePulse,
  validTime,
} from '../../../application';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { TextField } from '../TextField';

export function ClinicForm({ onDone }: { onDone?: () => void }) {
  const { t } = usePreferences();
  const { clinic, actions } = usePulse();
  const [name, setName] = useState(clinic?.name ?? '');
  const [afterHours, setAfterHours] = useState(clinic?.afterHours ?? '');
  const [daytime, setDaytime] = useState(clinic?.daytime ?? '');
  const [state, setState] = useState<'idle' | 'saved' | 'invalid'>('idle');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const ok = actions.setClinic({ name, afterHours, daytime });
    setState(ok ? 'saved' : 'invalid');
    if (ok) onDone?.();
  };
  return (
    <form className="card stack stack--sm" onSubmit={submit} aria-labelledby="pulse-clinic-title">
      <h2 id="pulse-clinic-title" className="title-lg cluster cluster--sm">
        <Icon name="phone" />
        {t('pulse.clinic.title')}
      </h2>
      <p className="muted">{t('pulse.clinic.lede')}</p>
      <TextField
        label={t('pulse.clinic.name')}
        value={name}
        maxLength={80}
        autoComplete="organization"
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label={t('pulse.clinic.afterHours')}
        value={afterHours}
        type="tel"
        required
        maxLength={32}
        hint={<span className="fine-print muted">{t('pulse.clinic.afterHoursHint')}</span>}
        error={state === 'invalid' ? t('pulse.clinic.invalid') : undefined}
        onChange={(e) => setAfterHours(e.target.value)}
      />
      <TextField
        label={t('pulse.clinic.daytime')}
        value={daytime}
        type="tel"
        maxLength={32}
        onChange={(e) => setDaytime(e.target.value)}
      />
      <div className="cluster cluster--sm">
        <Button type="submit">{t('pulse.clinic.save')}</Button>
        {state === 'saved' && <span className="muted">{t('pulse.clinic.saved')}</span>}
      </div>
    </form>
  );
}

function download(text: string, name: string) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReminderCard() {
  const { t } = usePreferences();
  const { reminder, actions, today } = usePulse();
  const patient = usePatient();
  const time = reminder?.time ?? DEFAULT_REMINDER_TIME;
  const on = reminder?.enabled === true;
  return (
    <section className="card stack stack--sm" aria-labelledby="pulse-reminder-title">
      <h2 id="pulse-reminder-title" className="title-lg cluster cluster--sm">
        <Icon name="bell" />
        {t('pulse.reminder.title')}
      </h2>
      <p className="muted">{t('pulse.reminder.lede')}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => actions.setReminder(e.target.checked, time)}
        />
        <span>{t('pulse.reminder.enable')}</span>
      </label>
      <div className="field">
        <label className="field__label" htmlFor="pulse-reminder-time">
          {t('pulse.reminder.time')}
        </label>
        <input
          id="pulse-reminder-time"
          className="field__input"
          type="time"
          value={time}
          onChange={(e) => validTime(e.target.value) && actions.setReminder(on, e.target.value)}
        />
      </div>
      {on && patient.notifications === 'default' && (
        <div>
          <Button variant="secondary" onClick={() => void patient.actions.requestNotifications()}>
            {t('pulse.reminder.allow')}
          </Button>
        </div>
      )}
      {on && patient.notifications === 'denied' && <Alert>{t('pulse.reminder.blocked')}</Alert>}
      <div>
        <Button
          variant="ghost"
          onClick={() =>
            download(
              dailyReminderIcs(
                time,
                { title: t('pulse.notify.title'), body: t('pulse.notify.body') },
                today,
                new Date(),
              ),
              t('pulse.reminder.fileName'),
            )
          }
        >
          <Icon name="calendar" />
          {t('pulse.reminder.calendar')}
        </Button>
      </div>
      <p className="fine-print muted">{t('pulse.reminder.calendarHint')}</p>
    </section>
  );
}
