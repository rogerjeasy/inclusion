// Daily Pulse: today's check-in and its triage, the clinic's numbers, fact drift,
// two weeks of trends, the visit agenda, the weekly Symptom Story and the reminder.
import { useState } from 'react';
import { usePreferences, usePulse } from '../../application';
import { ButtonLink, Button, Icon, PageStatus } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { CheckInForm } from '../components/pulse/CheckInForm';
import { ClinicForm, ReminderCard } from '../components/pulse/PulseSettings';
import { DriftCard, PulseAgenda, PulseTrends } from '../components/pulse/PulseTrends';
import { TriageCard } from '../components/pulse/TriageCard';
import { formatDate } from '../lib/format';
import { PATHS } from '../routing/paths';

export function PulsePage() {
  const { t, language } = usePreferences();
  const pulse = usePulse();
  const [editing, setEditing] = useState(false);
  const [clinicOpen, setClinicOpen] = useState(false);
  if (!pulse.ready) return <PageStatus />;
  const { result, todayCheckIn, clinic, drift, program, activityDays } = pulse;
  const showForm = editing || todayCheckIn === undefined;
  const showResult = result !== null && !editing;
  const time = todayCheckIn
    ? formatDate(language, todayCheckIn.at, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    : '';

  return (
    <PatientShell>
      <PageHeader eyebrow={t('pulse.eyebrow')} title={t('pulse.title')} lede={t('pulse.lede')} />
      {/* The triage card carries this line itself once it shows. */}
      {!showResult && (
        <p className="fine-print muted cluster cluster--sm">
          <Icon name="info" />
          {t('pulse.notInstead')}
        </p>
      )}
      {pulse.isDemo && <p className="fine-print muted">{t('pulse.demoNote')}</p>}

      {showResult && (
        <div className="stack stack--sm">
          <TriageCard
            result={result}
            clinic={clinic}
            program={program}
            activityDays={activityDays}
          />
          <div className="cluster cluster--sm">
            <span className="fine-print muted">{t('pulse.result.savedAt', { time })}</span>
            <Button variant="ghost" onClick={() => setEditing(true)}>
              {t('pulse.form.edit')}
            </Button>
          </div>
        </div>
      )}

      {(clinic === undefined || clinicOpen) && <ClinicForm onDone={() => setClinicOpen(false)} />}

      {showForm && (
        <CheckInForm
          key={todayCheckIn?.at ?? 'new'}
          initial={todayCheckIn}
          onSaved={() => setEditing(false)}
          {...(editing && { onCancel: () => setEditing(false) })}
        />
      )}

      {drift.map((p) => (
        <DriftCard key={`${p.fact}:${p.value}`} proposal={p} />
      ))}

      <PulseAgenda />
      <PulseTrends />

      <section className="card stack stack--sm" aria-labelledby="pulse-story-link">
        <h2 id="pulse-story-link" className="title-lg cluster cluster--sm">
          <Icon name="file" />
          {t('pulse.story.title')}
        </h2>
        <p className="muted">{t('pulse.story.lede')}</p>
        <div>
          <ButtonLink to={PATHS.pulseStory} variant="secondary">
            {t('pulse.story.open')}
          </ButtonLink>
        </div>
      </section>

      {clinic !== undefined && !clinicOpen && (
        <section className="card stack stack--sm" aria-labelledby="pulse-clinic-current">
          <h2 id="pulse-clinic-current" className="title-lg cluster cluster--sm">
            <Icon name="phone" />
            {t('pulse.clinic.title')}
          </h2>
          <p>
            {t('pulse.clinic.current', {
              name: clinic.name ?? t('pulse.result.clinicFallback'),
              phone: clinic.afterHours,
            })}
          </p>
          <div>
            <Button variant="ghost" onClick={() => setClinicOpen(true)}>
              {t('pulse.clinic.edit')}
            </Button>
          </div>
        </section>
      )}
      <ReminderCard />
    </PatientShell>
  );
}
